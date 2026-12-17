export function parseMediaResolution(
  resolution: string,
): { width: number; height: number; explicit: boolean } | null {
  const normalized = resolution.trim().toLowerCase();
  const video = /^(360|480|720|1080|1440|2160)p$/.exec(normalized);
  if (video) {
    const height = Number(video[1]);
    return { width: Math.round(height * 16 / 9), height, explicit: false };
  }
  const tier = /^(1|2|4|8)k$/.exec(normalized);
  if (tier) {
    const side = Number(tier[1]) * 1024;
    return { width: side, height: side, explicit: false };
  }
  if (normalized === '512') return { width: 512, height: 512, explicit: false };
  const match = /^(\d{2,5})x(\d{2,5})$/.exec(normalized);
  if (!match || !Number(match[1]) || !Number(match[2])) {
    return null;
  }

  return {
    width: Number(match[1]),
    height: Number(match[2]),
    explicit: true,
  };
}
