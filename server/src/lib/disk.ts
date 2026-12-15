import { statfs } from 'node:fs/promises';

export interface DiskUsage {
  totalBytes: number;
  freeBytes: number;
  /** 0–100, rounded up so "99.6 %" never reads as "99 %" */
  usedPct: number;
}

/** Disk use of the volume that holds `path`. Inside a container this is the host's disk (overlay). */
export async function diskUsage(path = '/'): Promise<DiskUsage> {
  const s = await statfs(path);
  const totalBytes = s.blocks * s.bsize;
  const freeBytes = s.bavail * s.bsize;
  const usedPct = totalBytes > 0 ? Math.ceil(((totalBytes - freeBytes) / totalBytes) * 100) : 0;
  return { totalBytes, freeBytes, usedPct };
}

export const DISK_WARN_PCT = 80;
export const DISK_ALERT_PCT = 85;
