"""Run with python3 -B scripts/test_migrate_gateway_media.py (opt in to Docker below)."""
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest
import uuid

import migrate_gateway_media as migration


class InventoryTests(unittest.TestCase):
    def test_bad_archive_entries(self):
        for key, kind in [("../other", tarfile.REGTYPE), ("/other", tarfile.REGTYPE),
                          ("link", tarfile.SYMTYPE), ("hard", tarfile.LNKTYPE),
                          ("device", tarfile.CHRTYPE), ("", tarfile.DIRTYPE)]:
            with self.subTest(key=key), io.BytesIO() as stream:
                with tarfile.open(fileobj=stream, mode="w") as archive:
                    root = tarfile.TarInfo("media")
                    root.type = tarfile.DIRTYPE
                    archive.addfile(root)
                    entry = tarfile.TarInfo("media/" + key)
                    entry.type = kind
                    archive.addfile(entry)
                stream.seek(0)
                with self.assertRaises(migration.Blocked):
                    migration.inventory(stream, "media")

    def test_storage_defaults_and_overrides(self):
        for value, path in [("", "/app/tmp/gateway-media"), (" ./ ", None),
                            ("old", "/app/old"), ("/srv/assets", "/srv/assets")]:
            container = {"Config": {"WorkingDir": "/app", "Env": ["GATEWAY_MEDIA_STORAGE_DIR=" + value]},
                         "Mounts": []}
            if path is None:
                with self.assertRaises(migration.Blocked):
                    migration.storage(container)
            else:
                self.assertEqual(migration.storage(container), (path, {}))

    def test_missing_video_wrong_owner_size_and_hash(self):
        tree = {"a/movie": dict(directory=False, sha="hash", size=5)}
        row = dict(kind="videos", key="a/movie", tenant="a", sha="hash", size=5)
        for change in [dict(key="a/missing"), dict(tenant="b"), dict(sha="bad"), dict(size=4)]:
            with self.assertRaises(migration.Blocked):
                migration.check_rows([row | change], tree)
        with self.assertRaises(migration.Blocked):
            migration.check_rows([dict(kind="images", size=4, stored="bad", sha="hash")], tree)


def docker(*args):
    return subprocess.check_output(["docker", *args], timeout=45).decode().strip()


@unittest.skipUnless(os.getenv("LXP_MEDIA_DOCKER_TEST") == "1", "requires disposable Docker fixtures")
class DockerTest(unittest.TestCase):
    def test_offline_copy_recovery_and_authenticated_reads(self):
        project = "lxpmedia" + uuid.uuid4().hex
        volume = project + "_gateway_media"
        restored = volume + "_recovered"
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        folder = Path(temp.name).resolve() / "snapshot"
        tenant, user, video, image = [str(uuid.uuid4()) for _ in range(4)]
        key = tenant + "/" + video + ".mp4"
        gateway_env = ["-e", "DATABASE_HOST=postgres", "-e", "DATABASE_NAME=postgres", "-w", "/app"]

        def remove_fixture(cid):
            if cid in docker("ps", "-aq", "--no-trunc").split():
                docker("rm", "-f", "-v", cid)

        def fixture(service, *args):
            cid = docker("run", "--pull=never", "-d", "--label", "com.docker.compose.project=" + project,
                         "--label", "com.docker.compose.service=" + service, *args)
            self.addCleanup(remove_fixture, cid)
            return cid

        def cleanup():
            names = docker("volume", "ls", "-q").split()
            for name in (volume, restored):
                if name in names:
                    docker("volume", "rm", name)

        self.addCleanup(cleanup)

        def cli(action, *args, error=None, tokens=None):
            result = subprocess.run([sys.executable, "-B", migration.__file__, action, "--project", project,
                                     "--backup", str(folder), *args], text=True, capture_output=True,
                                    input=json.dumps(tokens), timeout=90)
            if error:
                self.assertNotEqual(result.returncode, 0)
                self.assertIn(error, result.stderr)
            else:
                self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            return result.stdout

        db = fixture("postgres", "--network", "none", "-e", "POSTGRES_HOST_AUTH_METHOD=trust",
                     "-e", "POSTGRES_USER=postgres", "-e", "POSTGRES_DB=postgres", "postgres:17.9-alpine")
        for _ in range(60):
            if subprocess.run(["docker", "exec", db, "pg_isready", "-h", "127.0.0.1"],
                              capture_output=True).returncode == 0:
                break
            time.sleep(.5)
        docker("exec", db, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-c", f"""
          CREATE TABLE media_assets(id uuid, tenant_id uuid, user_id uuid, storage_key text,
            byte_size int, sha256 text, mime_type text);
          CREATE TABLE image_assets(id uuid, tenant_id uuid, user_id uuid, data_url text,
            content_hash text, mime_type text);
          CREATE TABLE image_jobs(id uuid, provider_metadata jsonb);
          INSERT INTO media_assets VALUES ('{video}','{tenant}','{user}','{key}',5,
            '{hashlib.sha256(b'movie').hexdigest()}','video/mp4');
          INSERT INTO image_assets VALUES ('{image}','{tenant}','{user}','data:image/png;base64,cG5n',
            '{hashlib.sha256(b'png').hexdigest()}','image/png');
          INSERT INTO image_jobs VALUES ('{image}','{{"storageOutputs":["gs://example/test"]}}');
        """)
        source = fixture("gateway-api", "--network", "none", *gateway_env, "-e",
                         "GATEWAY_MEDIA_STORAGE_DIR=legacy", "node:22-alpine", "sleep", "infinity")
        docker("exec", source, "sh", "-ec",
               f"mkdir -p legacy/{tenant}; printf movie > legacy/{key}; printf extra > legacy/spare.png; "
               f"chmod 750 legacy; chmod 710 legacy/{tenant}; chmod 640 legacy/{key}; "
               f"chown -R 2345:3456 legacy")
        self.assertIn("2 files", cli("dry-run"))
        cli("apply", error="Stop the original")
        cli("apply", "--manifest-sha256", "0" * 64, error="Recorded backup directory missing")
        self.assertFalse(folder.exists())
        self.assertNotIn(volume, docker("volume", "ls", "-q").split())
        docker("stop", "-t", "1", source)
        with migration.freeze(db):
            denied = subprocess.run(["docker", "exec", db, "psql", "-U", "postgres", "-v", "ON_ERROR_STOP=1",
                                     "-c", "SET lock_timeout='250ms'; UPDATE media_assets SET byte_size=0"],
                                    capture_output=True, timeout=10)
            self.assertNotEqual(denied.returncode, 0)
            self.assertIn(b"lock timeout", denied.stderr)
        self.assertIn("Offline verification passed", cli("apply"))
        docker("exec", db, "createdb", "-U", "postgres", "rehearsal")
        with (folder / "postgres.dump").open("rb") as src:
            docker_restore = ["docker", "exec", "-i", db, "pg_restore", "-U", "postgres",
                              "--exit-on-error", "-d", "rehearsal"]
            subprocess.run(docker_restore, stdin=src, check=True, timeout=30)
        restored_rows = docker("exec", db, "psql", "-XqAt", "-U", "postgres", "-d", "rehearsal",
                               "-c", migration.LEDGER)
        self.assertEqual([json.loads(line) for line in restored_rows.splitlines()], migration.ledger(db))
        sha = migration.checksum(folder / "manifest.json")
        reuse = ["--manifest-sha256", sha]
        cli("apply", error="previously recorded manifest")
        cli("apply", "--manifest-sha256", "0" * 64, error="manifest SHA-256")
        self.assertIn("Copy skipped", cli("apply", *reuse))
        docker("exec", db, "psql", "-U", "postgres", "-c", "UPDATE media_assets SET storage_key='changed'")
        cli("restore", "--volume", restored, *reuse, error="Database changed")
        self.assertNotIn(restored, docker("volume", "ls", "-q").split())
        docker("exec", db, "psql", "-U", "postgres", "-c", f"UPDATE media_assets SET storage_key='{key}'")
        cli("restore", "--volume", restored, *reuse)
        docker("run", "--rm", "--network", "none", "-v", restored + ":/test", "node:22-alpine",
               "sh", "-c", "printf conflict > /test/spare.png")
        cli("restore", "--volume", restored, *reuse, error="Conflicting")
        self.assertEqual(migration.scan(source, "/app/legacy")[key]["uid"], 2345)
        # Only the disposable fixture is replaced, after successful verification.
        docker("rm", source)
        server = """
          const http = require('node:http'), fs = require('node:fs');
          http.createServer((req,res) => {
            if (req.headers.authorization === 'Bearer corrupted')
              return res.writeHead(200,{'Content-Type':'video/mp4'}).end('wrong');
            if (req.headers.authorization !== 'Bearer fixture') return res.writeHead(403).end();
            if (req.url === '/api/v1/videos/assets/VIDEO/content')
              return res.writeHead(200,{'Content-Type':'video/mp4'}).end(fs.readFileSync('tmp/gateway-media/KEY'));
            if (req.url === '/api/v1/images/assets/IMAGE/content')
              return res.writeHead(200,{'Content-Type':'image/png'}).end('png');
            res.writeHead(404).end();
          }).listen(3001);
        """.replace("VIDEO", video).replace("IMAGE", image).replace("KEY", key)
        fixture("gateway-api", *gateway_env, "-p", "127.0.0.1::3001", "-v",
                volume + ":" + migration.DEFAULT_DIR, "node:22-alpine", "node", "-e", server)
        owner = tenant + "/" + user
        cli("verify", *reuse, tokens={}, error="Missing valid owner")
        cli("verify", *reuse, tokens={owner: "wrong"}, error="403")
        cli("verify", *reuse, tokens={owner: "corrupted"}, error="checksum mismatch")
        self.assertIn("Verified 2", cli("verify", *reuse, tokens={owner: "fixture"}))
        with (folder / "media.tar").open("ab") as backup:
            backup.write(b"tampered")
        cli("verify", *reuse, tokens={}, error="archive SHA-256")


if __name__ == "__main__":
    unittest.main(verbosity=2)
