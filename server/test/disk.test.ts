import { describe, expect, it } from 'vitest';
import { DISK_ALERT_PCT, diskUsage } from '../src/lib/disk.js';

describe('diskUsage', () => {
  it('reports sane numbers for the root volume', async () => {
    const d = await diskUsage('/');
    expect(d.totalBytes).toBeGreaterThan(0);
    expect(d.freeBytes).toBeGreaterThanOrEqual(0);
    expect(d.freeBytes).toBeLessThanOrEqual(d.totalBytes);
    expect(d.usedPct).toBeGreaterThanOrEqual(0);
    expect(d.usedPct).toBeLessThanOrEqual(100);
  });

  it('alerts from 85 %', () => {
    expect(DISK_ALERT_PCT).toBe(85);
  });
});
