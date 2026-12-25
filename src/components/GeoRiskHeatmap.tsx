import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { Globe2, ShieldAlert } from 'lucide-react';
import clsx from 'clsx';
import type { GeoRiskAlert } from '../types';
import { formatMoney } from './ui/Primitives';

interface GeoRiskHeatmapProps {
  alerts: GeoRiskAlert[];
  onSelectAlert?: (alert: GeoRiskAlert) => void;
}

// Simplified stylized continent outlines in equirectangular viewBox (0 0 1000 480)
const CONTINENT_PATHS = [
  // North America
  'M85,82 L150,58 L245,62 L305,98 L295,142 L255,178 L215,212 L195,248 L175,245 L160,210 L125,180 L92,135 Z',
  // Greenland
  'M325,38 L398,32 L412,72 L365,92 L330,72 Z',
  // South America
  'M230,260 L292,268 L338,315 L312,378 L272,438 L245,428 L235,365 L218,308 Z',
  // Europe
  'M448,78 L538,68 L578,108 L555,152 L492,162 L448,142 L438,108 Z',
  // Africa
  'M452,174 L548,172 L608,215 L602,285 L558,368 L518,392 L485,335 L465,268 L435,222 Z',
  // Asia
  'M565,72 L725,62 L855,95 L872,168 L805,222 L735,235 L685,265 L645,235 L610,192 L565,165 Z',
  // Australia / Oceania
  'M778,318 L868,315 L898,365 L862,402 L788,388 L768,352 Z',
];

function project(lat: number, lng: number) {
  const x = ((lng + 180) / 360) * 1000;
  const y = ((90 - lat) / 180) * 480;
  return { x: Math.max(24, Math.min(976, x)), y: Math.max(24, Math.min(456, y)) };
}

export function GeoRiskHeatmap({ alerts, onSelectAlert }: GeoRiskHeatmapProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [regionFilter, setRegionFilter] = useState<string>('ALL');

  const regions = useMemo(() => {
    const map = new Map<string, { region: string; count: number; exposure: number; critical: number }>();
    for (const a of alerts) {
      const curr = map.get(a.region) || { region: a.region, count: 0, exposure: 0, critical: 0 };
      curr.count += 1;
      curr.exposure += a.amountAtRiskUsd;
      if (a.severity === 'CRITICAL' || a.severity === 'HIGH') curr.critical += 1;
      map.set(a.region, curr);
    }
    return Array.from(map.values()).sort((a, b) => b.exposure - a.exposure);
  }, [alerts]);

  const visibleAlerts = useMemo(
    () => (regionFilter === 'ALL' ? alerts : alerts.filter((a) => a.region === regionFilter)),
    [alerts, regionFilter]
  );

  const hovered = visibleAlerts.find((a) => a.id === hoveredId) || null;

  const markerColor = (sev: GeoRiskAlert['severity']) =>
    sev === 'CRITICAL'
      ? '#DC2626'
      : sev === 'HIGH'
      ? '#D97706'
      : sev === 'MEDIUM'
      ? '#2563EB'
      : '#047857';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
      <div className="xl:col-span-8 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div className="flex items-center gap-2">
            <Globe2 className="w-4 h-4 text-[var(--color-orbi-accent)]" />
            <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Global Exposure Distribution</h2>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-[var(--color-orbi-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-red-600" /> Critical
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-amber-500" /> High
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-blue-600" /> Medium
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-600" /> Low
            </span>
          </div>
        </div>

        <div className="relative flex-1 min-h-[280px] rounded-xl bg-[var(--color-orbi-surface-elevated)] border border-[var(--color-orbi-border)] overflow-hidden">
          <svg viewBox="0 0 1000 480" className="w-full h-full object-contain" role="img" aria-label="Global risk exposure map">
            {/* Subtle graticule lines */}
            {[120, 240, 360].map((y) => (
              <line key={y} x1="0" y1={y} x2="1000" y2={y} stroke="var(--color-orbi-border)" strokeWidth="1" strokeDasharray="4 6" />
            ))}
            {[200, 400, 600, 800].map((x) => (
              <line key={x} x1={x} y1="0" x2={x} y2="480" stroke="var(--color-orbi-border)" strokeWidth="1" strokeDasharray="4 6" />
            ))}

            {/* Stylized world continents */}
            {CONTINENT_PATHS.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="var(--color-orbi-border)"
                fillOpacity="0.58"
                stroke="var(--color-orbi-border-strong)"
                strokeWidth="1"
              />
            ))}

            {/* Alert markers */}
            {visibleAlerts.map((alert) => {
              const { x, y } = project(alert.lat, alert.lng);
              const color = markerColor(alert.severity);
              const radius = alert.severity === 'CRITICAL' ? 11 : alert.severity === 'HIGH' ? 9 : 7;
              const active = hoveredId === alert.id;
              return (
                <g
                  key={alert.id}
                  transform={`translate(${x}, ${y})`}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredId(alert.id)}
                  onMouseLeave={() => setHoveredId(null)}
                  onClick={() => onSelectAlert?.(alert)}
                >
                  <circle r={radius + 10} fill={color} fillOpacity={active ? 0.28 : 0.14} />
                  <circle r={radius} fill={color} stroke="white" strokeWidth="2.2" />
                </g>
              );
            })}
          </svg>

          {hovered && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-xs rounded-xl border border-[var(--color-orbi-border-strong)] bg-[var(--color-orbi-surface)] p-3 shadow-lg pointer-events-none"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--color-orbi-text)] truncate">{hovered.title}</span>
                <span className="font-numeric font-medium text-[var(--color-orbi-danger)] shrink-0">
                  {formatMoney(hovered.amountAtRiskUsd, 'USD', true)}
                </span>
              </div>
              <div className="mt-1 text-[11px] text-[var(--color-orbi-text-muted)]">
                {hovered.countryName} · {hovered.affectedName} · {hovered.severity}
              </div>
            </motion.div>
          )}
        </div>
      </div>

      <div className="xl:col-span-4 rounded-2xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)] p-5 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h2 className="text-sm font-semibold text-[var(--color-orbi-text)]">Exposure by Region</h2>
          {regionFilter !== 'ALL' && (
            <button
              type="button"
              onClick={() => setRegionFilter('ALL')}
              className="text-xs font-medium text-[var(--color-orbi-accent)] hover:underline"
            >
              Reset
            </button>
          )}
        </div>

        <div className="space-y-3 flex-1">
          {regions.length === 0 ? (
            <div className="py-10 text-center text-xs text-[var(--color-orbi-text-muted)]">
              <ShieldAlert className="w-5 h-5 mx-auto mb-2 opacity-60" />
              No regional risk alerts recorded.
            </div>
          ) : (
            regions.map((item) => {
              const selected = regionFilter === item.region;
              return (
                <button
                  key={item.region}
                  type="button"
                  onClick={() => setRegionFilter(selected ? 'ALL' : item.region)}
                  className={clsx(
                    'w-full text-left rounded-xl border p-3.5 transition-colors',
                    selected
                      ? 'border-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent-glow)]'
                      : 'border-[var(--color-orbi-border)] hover:bg-[var(--color-orbi-surface-hover)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-[var(--color-orbi-text)]">{item.region}</span>
                    <span className="font-numeric text-sm font-semibold text-[var(--color-orbi-text)]">
                      {formatMoney(item.exposure, 'USD', true)}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-[var(--color-orbi-text-muted)]">
                    {item.count} alert{item.count === 1 ? '' : 's'} · {item.critical} high/critical
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
