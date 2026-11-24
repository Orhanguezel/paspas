import { readFile, statfs } from 'node:fs/promises';
import { cpus, loadavg, totalmem } from 'node:os';
import { setTimeout } from 'node:timers/promises';

type CpuCounters = { idle: number; total: number };

function cpuCounters(): CpuCounters {
  return cpus().reduce(({ idle, total }, { times }) => ({
    idle: idle + times.idle,
    total: total + times.user + times.nice + times.sys + times.idle + times.irq,
  }), { idle: 0, total: 0 });
}

function percentage(value: number, total: number) {
  return total > 0 ? Math.round(Math.min(100, Math.max(0, value / total * 100)) * 10) / 10 : 0;
}

export async function getServerResources() {
  const cpuBefore = cpuCounters();
  const [disk, meminfo] = await Promise.all([
    statfs('/'),
    readFile('/proc/meminfo', 'utf8'),
    setTimeout(300),
  ]);
  const cpuAfter = cpuCounters();
  const cpuTime = cpuAfter.total - cpuBefore.total;
  const idleTime = cpuAfter.idle - cpuBefore.idle;
  const memoryTotal = totalmem();
  const availableMatch = /^MemAvailable:\s+(\d+)\s+kB$/m.exec(meminfo);
  if (!availableMatch || !memoryTotal || !disk.blocks || cpuTime <= 0) throw new Error('server_resource_sample_unavailable');
  const memoryAvailable = Math.min(memoryTotal, Number(availableMatch[1]) * 1024);
  const diskUsed = (disk.blocks - disk.bfree) * disk.bsize;
  const diskAvailable = disk.bavail * disk.bsize;

  return {
    sampledAt: new Date().toISOString(),
    disk: {
      totalBytes: disk.blocks * disk.bsize,
      usedBytes: diskUsed,
      availableBytes: diskAvailable,
      usedPercent: percentage(diskUsed, diskUsed + diskAvailable),
    },
    memory: {
      totalBytes: memoryTotal,
      usedBytes: memoryTotal - memoryAvailable,
      availableBytes: memoryAvailable,
      usedPercent: percentage(memoryTotal - memoryAvailable, memoryTotal),
    },
    cpu: {
      logicalCores: cpus().length,
      usedPercent: percentage(cpuTime - idleTime, cpuTime),
      loadAverage: loadavg(),
    },
  };
}
