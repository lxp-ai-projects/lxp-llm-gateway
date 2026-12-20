"""Offline, copy-only migration for the single-host VPS Compose deployment."""
import argparse
from contextlib import contextmanager
import hashlib
import http.client
import json
import os
from pathlib import Path
import posixpath
import re
import subprocess
import sys
import tarfile
import uuid

DEFAULT_DIR = "/app/tmp/gateway-media"
PROJECT = "lxp-llm-gateway-vps"


class Blocked(Exception):
    pass


def require(ok, reason):
    if not ok:
        raise Blocked(reason)


def docker(*args, output=subprocess.PIPE, stdin=None):
    # Never echo inspect output, SQL errors, credentials or media to the terminal.
    p = subprocess.run(["docker", *args], stdin=stdin or subprocess.DEVNULL,
                       stdout=output, stderr=subprocess.DEVNULL)
    require(p.returncode == 0, f"Docker {args[0]} failed. Check local daemon, paths, permissions and free space")
    return p.stdout


def service(project, name):
    ids = docker("ps", "-aq", "--no-trunc", "--filter", f"label=com.docker.compose.project={project}",
                 "--filter", f"label=com.docker.compose.service={name}").decode().split()
    require(len(ids) == 1, f"Expected exactly one {name} container including stopped replicas")
    return json.loads(docker("inspect", ids[0]))[0]


def env(container, key):
    return dict(s.split("=", 1) for s in container["Config"]["Env"] if "=" in s).get(key)


def storage(container):
    configured = env(container, "GATEWAY_MEDIA_STORAGE_DIR")
    base = configured if configured and configured.strip() else "tmp/gateway-media"
    path = posixpath.normpath(posixpath.join(container["Config"]["WorkingDir"] or "/", base))
    require(re.fullmatch(r"/[a-zA-Z0-9_./-]+", path) and not path.startswith("//"),
            "Unsafe storage root")
    mounts = [m for m in container["Mounts"]
              if posixpath.commonpath([path, m["Destination"]]) == m["Destination"]]
    require(len(mounts) <= 1 and not any(m["Destination"].startswith(path + "/")
                                        for m in container["Mounts"]), "Nested mounts require manual review")
    mount = mounts[0] if mounts else {}
    require(mount.get("Type") in (None, "volume", "bind"), "Unsupported storage mount")
    return path, mount


def digest(stream, limit=None):
    h = hashlib.sha256()
    size = 0
    while chunk := stream.read(1024 * 1024):
        size += len(chunk)
        require(limit is None or size <= limit, "Response larger than recorded asset")
        h.update(chunk)
    return size, h.hexdigest()


def checksum(path):
    with path.open("rb") as src:
        return digest(src)[1]


def inventory(stream, root):
    entries = {}
    with tarfile.open(fileobj=stream, mode="r|") as archive:
        for m in archive:
            parts = m.name.split("/")
            require(parts[0] == root and all(p not in ("", ".", "..") and "\\" not in p for p in parts),
                    "Unexpected archive path")
            key = "/".join(parts[1:])
            require(key not in entries and (m.isdir() or m.isreg()) and not m.issparse()
                    and not m.mode & 0o7000 and (key or m.isdir()),
                    "Duplicate, link, special file or unsupported mode")
            entry = dict(mode=m.mode, uid=m.uid, gid=m.gid, directory=m.isdir())
            if m.isreg():
                size, sha = digest(archive.extractfile(m))
                require(size == m.size, "Truncated file")
                entry.update(size=size, sha=sha)
            entries[key] = entry
    require("" in entries, "Archive missing root directory")
    return entries


def scan(cid, path):
    with subprocess.Popen(["docker", "cp", "-a", f"{cid}:{path}", "-"],
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as p:
        try:
            entries = inventory(p.stdout, posixpath.basename(path))
            while p.stdout.read(65536):
                pass
            require(p.wait() == 0, "Incomplete filesystem inventory")
            return entries
        finally:
            p.stdout.close()


# The bootstrap role must see every tenant. row_security=off fails on filtered reads.
PSQL = 'exec psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"'
LEDGER = """
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL row_security=off;
SELECT json_build_object('kind','videos','id',id,'tenant',tenant_id,'user',user_id,
 'key',storage_key,'size',byte_size,'sha',sha256,'mime',mime_type)
 FROM public.media_assets ORDER BY id;
SELECT json_build_object('kind','images','id',id,'tenant',tenant_id,'user',user_id,
 'size',octet_length(data),'sha',encode(sha256(data),'hex'),'stored',content_hash,'mime',mime_type)
 FROM (SELECT *,decode(split_part(data_url,',',2),'base64') AS data FROM public.image_assets) i ORDER BY id;
SELECT json_build_object('kind','external','id',id,'sha',
 encode(sha256(convert_to((provider_metadata->'storageOutputs')::text,'UTF8')),'hex'))
 FROM public.image_jobs WHERE provider_metadata ? 'storageOutputs' ORDER BY id;
COMMIT;
"""


def ledger(db):
    result = docker("exec", db, "sh", "-c", PSQL + ' -c "$1"', "sh", LEDGER)
    return [json.loads(line) for line in result.splitlines()]


@contextmanager
def freeze(db):
    # Hold a write barrier on asset rows while the stopped gateway is copied.
    with subprocess.Popen(["docker", "exec", "-i", db, "sh", "-c", PSQL], stdin=subprocess.PIPE,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as p:
        def confirm():
            p.stdin.write(b"SELECT 1;\n")
            p.stdin.flush()
            require(p.stdout.readline().strip() == b"1", "PostgreSQL write barrier unavailable")

        try:
            p.stdin.write(b"BEGIN;\nLOCK TABLE public.media_assets, public.image_assets, "
                          b"public.image_jobs IN SHARE MODE NOWAIT;\n")
            confirm()
            yield confirm
        finally:
            p.stdin.close()  # EOF rolls back the lock-only transaction.


def check_rows(rows, tree):
    for row in rows:
        if row["kind"] == "videos":
            key = row["key"]
            item = tree.get(key)
            require(key.startswith(row["tenant"] + "/") and item and not item["directory"],
                    "Missing video or tenant-relative key mismatch")
            for field in ("size", "sha"):
                require(row[field] in (None, item[field]), "Video checksum or size mismatch")
        elif row["kind"] == "images":
            require(row["size"] > 0 and row["stored"] in (None, row["sha"]), "Image checksum mismatch")
    files = [item for item in tree.values() if not item["directory"]]
    images = [r for r in rows if r["kind"] == "images"]
    print(f"Filesystem {len(files)} files, {sum(f['size'] for f in files)} bytes. "
          f"PostgreSQL {sum(r['kind']=='videos' for r in rows)} videos, "
          f"{len(images)} images, {sum(r['size'] for r in images)} image bytes.")


def backup(folder, source, db, snapshot):
    folder.mkdir(mode=0o700)
    with (folder / "postgres.dump").open("xb") as out:
        docker("exec", db, "sh", "-c",
               'exec pg_dump --lock-wait-timeout=10s -Fc -U "$POSTGRES_USER" -d "$POSTGRES_DB"', output=out)
    with (folder / "media.tar").open("xb") as out:
        docker("cp", "-a", f"{source}:{snapshot['path']}", "-", output=out)
    snapshot["checksums"] = {name: checksum(folder / name) for name in ("media.tar", "postgres.dump")}
    with (folder / "manifest.json").open("x", encoding="utf8") as file:
        json.dump(snapshot, file, sort_keys=True)
    if os.name == "posix":
        for item in (folder / "postgres.dump", folder / "media.tar", folder / "manifest.json", folder, folder.parent):
            fd = os.open(item, os.O_RDONLY)
            try:
                os.fsync(fd)
            finally:
                os.close(fd)
    print("Record manifest SHA-256 separately", checksum(folder / "manifest.json"), flush=True)


def read_backup(folder, db, expected):
    for name in ("manifest.json", "media.tar", "postgres.dump"):
        file = folder / name
        require(file.is_file() and not file.is_symlink(), "Missing or unsafe backup file")
    require(checksum(folder / "manifest.json") == expected, "Backup manifest SHA-256 mismatch")
    snapshot = json.loads((folder / "manifest.json").read_bytes())
    for name in ("media.tar", "postgres.dump"):
        require(checksum(folder / name) == snapshot["checksums"][name], "Backup archive SHA-256 mismatch")
    with (folder / "media.tar").open("rb") as src:
        require(inventory(src, posixpath.basename(snapshot["path"])) == snapshot["tree"],
                "Media backup differs from inventory")
    with (folder / "postgres.dump").open("rb") as src:
        docker("exec", "-i", db, "pg_restore", "-f", "/dev/null", stdin=src)
    return snapshot


def extract(helper, archive):
    # Rebuild only validated regular files and directories, retaining numeric owners.
    with subprocess.Popen(["docker", "exec", "-i", helper, "sh", "-c",
                           "umask 000; exec tar -xpf - -C /target"], stdin=subprocess.PIPE,
                          stderr=subprocess.DEVNULL) as p:
        try:
            with tarfile.open(archive, "r|") as src, tarfile.open(fileobj=p.stdin, mode="w|") as dst:
                for member in src:
                    require(member.isdir() or member.isreg(), "Unsupported backup entry")
                    name = member.name.split("/")[1:]
                    require(all(x not in ("", ".", "..") for x in name), "Invalid backup entry")
                    member.name = "/".join(name) or "."
                    member.uname = member.gname = ""
                    member.pax_headers = {}
                    dst.addfile(member, src.extractfile(member) if member.isreg() else None)
        finally:
            p.stdin.close()
        require(p.wait() == 0, "Extraction failed. Preserve partial target and use a fresh volume")


def users(volume):
    return docker("ps", "-aq", "--no-trunc", "--filter", "volume=" + volume).decode().split()


@contextmanager
def target_volume(project, volume, image):
    label = "lxp.gateway.media.project"
    if volume not in docker("volume", "ls", "-q").decode().split():
        docker("volume", "create", "--label", f"{label}={project}", volume)
    info = json.loads(docker("volume", "inspect", volume))[0]
    require((info["Labels"] or {}).get(label) == project and info["Driver"] == "local"
            and not info["Options"] and not users(volume), "Destination is foreign, attached or non-local")
    helper = docker("run", "--rm", "-d", "--network", "none", "--read-only", "--user", "0:0",
                    "--name", project + "-media-copy-lock", "--mount",
                    f"type=volume,src={volume},dst=/target,volume-nocopy",
                    "--entrypoint", "sleep", image, "infinity").decode().strip()
    try:
        yield helper
    finally:
        docker("stop", "-t", "1", helper)


def check_routes(rows, tree, tokens, port):
    checked = 0
    for row in rows:
        if row["kind"] == "external":
            continue
        owner = row["tenant"] + "/" + row["user"]
        token = tokens.get(owner)
        require(isinstance(token, str) and re.fullmatch(r"[A-Za-z0-9._~-]+", token),
                "Missing valid owner credential. Route coverage incomplete")
        expected = tree[row["key"]] if row["kind"] == "videos" else row
        path = f"/api/v1/{row['kind']}/assets/{uuid.UUID(row['id'])}/content"
        # No proxy, redirect, cookie jar or bearer credentials in process arguments.
        conn = http.client.HTTPConnection("127.0.0.1", port, timeout=60)
        try:
            conn.request("GET", path, headers={"Authorization": "Bearer " + token})
            with conn.getresponse() as response:
                require(response.status == 200, f"Asset {checked+1} returned HTTP {response.status}")
                require(not row["mime"] or response.headers.get_content_type() == row["mime"],
                        "Asset content type mismatch")
                require(digest(response, expected["size"]) == (expected["size"], expected["sha"]),
                        "Asset route size or checksum mismatch")
        finally:
            conn.close()
        checked += 1
    print(f"Verified {checked} authenticated content responses")


def run(args):
    endpoint = docker("context", "inspect", "--format", "{{.Endpoints.docker.Host}}").decode().strip()
    require(endpoint.startswith(("unix://", "npipe://")) and not os.getenv("DOCKER_HOST"),
            "Use the local Docker context with DOCKER_HOST unset")
    project = args.project
    require(re.fullmatch(r"[a-z0-9][a-z0-9_-]*", project), "Invalid Compose project")
    volume = args.volume or project + "_gateway_media"
    require(re.fullmatch(re.escape(project) + r"_gateway_media(?:_[a-z0-9_-]+)?", volume),
            "Expected project-scoped gateway_media volume")
    gateway = service(project, "gateway-api")
    postgres = service(project, "postgres")
    cid, db = gateway["Id"], postgres["Id"]
    path, mount = storage(gateway)
    print(f"Source {cid[:12]} {path} ({mount.get('Type', 'writable layer')}). Destination {volume}")
    require(postgres["State"]["Running"] and env(gateway, "DATABASE_HOST") == "postgres"
            and env(gateway, "DATABASE_NAME") == env(postgres, "POSTGRES_DB"),
            "Expected the same local Compose PostgreSQL database")
    if args.action == "dry-run":
        tree = scan(cid, path)
        check_rows(ledger(db), tree)
        print("Read-only inventory only. Offline verification still required.")
        return

    folder = args.backup
    require(folder and folder.is_absolute() and not folder.is_symlink(), "Provide an absolute private backup path")
    if args.manifest_sha256 is not None:
        require(folder.is_dir(), "Recorded backup directory missing. Refusing a new snapshot")
    if args.action != "apply" or folder.exists():
        require(re.fullmatch(r"[0-9a-f]{64}", args.manifest_sha256 or ""),
                "Provide the previously recorded manifest SHA-256")
    if mount.get("Source"):
        origin = Path(mount["Source"]).resolve()
        require(not folder.resolve().is_relative_to(origin), "Keep backups outside the source mount")
    if args.action == "verify":
        require(gateway["State"]["Status"] == "running" and path == DEFAULT_DIR
                and mount.get("Name") == volume and mount["Destination"] == path
                and mount["RW"] and users(volume) == [cid], "Gateway must exclusively mount the expected volume")
        data = read_backup(folder, db, args.manifest_sha256)
        require(data["project"] == project and cid != data["source"], "Expected a replacement gateway")
        require(scan(cid, path) == data["tree"] and ledger(db) == data["rows"], "Post-cutover integrity mismatch")
        ports = gateway["NetworkSettings"]["Ports"].get("3001/tcp") or []
        require(len(ports) == 1 and ports[0]["HostIp"] == "127.0.0.1", "Expected loopback-only gateway")
        check_routes(data["rows"], data["tree"], json.load(sys.stdin), int(ports[0]["HostPort"]))
        return

    def offline():
        current = service(project, "gateway-api")
        require(current["Id"] == cid and current["State"]["Status"] == "exited"
                and current["State"]["StartedAt"] == gateway["State"]["StartedAt"]
                and not current["HostConfig"]["AutoRemove"], "Stop the original gateway and every writer first")
        require(mount.get("Name") != volume, "Source and destination must be distinct")
        if mount.get("Name"):
            require(users(mount["Name"]) == [cid], "Shared source volume requires manual isolation")
        if mount.get("Type") == "bind":
            for other in docker("ps", "-q", "--no-trunc").decode().split():
                for active in json.loads(docker("inspect", other))[0]["Mounts"]:
                    if active.get("Source") and active["RW"]:
                        other_path = Path(active["Source"]).resolve()
                        require(not origin.is_relative_to(other_path) and not other_path.is_relative_to(origin),
                                "Another container can write to the bind mount")

    offline()
    with freeze(db) as confirm:
        if args.action == "apply" and not folder.exists():
            tree = scan(cid, path)
            rows = ledger(db)
            check_rows(rows, tree)
            data = dict(project=project, source=cid, path=path, tree=tree, rows=rows)
            backup(folder, cid, db, data)
            require(read_backup(folder, db, checksum(folder / "manifest.json")) == data,
                    "Backup changed during verification")
        else:
            data = read_backup(folder, db, args.manifest_sha256)
            require(data["project"] == project, "Backup belongs to another project")
            check_rows(data["rows"], data["tree"])
            if args.action == "apply":
                require((cid, path) == (data["source"], data["path"]), "Original container or path changed")

        def validate():
            offline()
            confirm()
            require(ledger(db) == data["rows"], "Database changed since backup")
            if args.action == "apply":
                require(scan(cid, path) == data["tree"], "Original changed since backup")

        validate()
        with target_volume(project, volume, gateway["Image"]) as helper:
            before = scan(helper, "/target")
            if before != data["tree"]:
                require(list(before) == [""], "Conflicting or partial target. Use a fresh volume")
                require(users(volume) == [helper], "Destination in use")
                offline()
                confirm()
                extract(helper, folder / "media.tar")
            else:
                print("Identical destination. Copy skipped.")
            validate()
            require(users(volume) == [helper] and scan(helper, "/target") == data["tree"],
                    "Destination differs in paths, sizes, SHA-256, owner or mode")
        confirm()
    print("Offline verification passed. Gateway remains stopped. Independent backup and owner approval required.")


if __name__ == "__main__":
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["dry-run", "apply", "restore", "verify"])
    parser.add_argument("--project", default=PROJECT)
    parser.add_argument("--volume")
    parser.add_argument("--backup", type=Path)
    parser.add_argument("--manifest-sha256", help="Previously recorded SHA-256, required to reuse a backup")
    try:
        run(parser.parse_args())
    except Blocked as error:
        sys.exit(f"BLOCKED. {error}")
    except (OSError, ValueError, tarfile.TarError, http.client.HTTPException, KeyError, TypeError) as error:
        sys.exit(f"BLOCKED. {type(error).__name__}. Check source, backup, database and input format.")
