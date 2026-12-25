import { SystemHealth } from './types';

export const mockHealth: SystemHealth = {
  status: 'healthy',
  uptime: 99.998,
  activeNodes: 142,
  lastDeployed: '2026-05-26T23:00:00Z',
  version: 'v4.12.0-rc2',
  activeCloud: 'Primary',
};

export const chartData = [
  { time: '00:00', volume: 1.2, risk: 2 },
  { time: '04:00', volume: 1.5, risk: 1 },
  { time: '08:00', volume: 4.8, risk: 5 },
  { time: '12:00', volume: 8.2, risk: 4 },
  { time: '16:00', volume: 6.1, risk: 8 },
  { time: '20:00', volume: 3.4, risk: 3 },
  { time: '24:00', volume: 2.1, risk: 2 },
];
