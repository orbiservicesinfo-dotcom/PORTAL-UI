import React, { useEffect, useMemo, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Globe, Layers, Map as MapIcon, Minus, Plus, RefreshCw, ShieldAlert, Zap } from 'lucide-react';
import clsx from 'clsx';
import { APIProvider, AdvancedMarker, Map, Pin, useMap } from '@vis.gl/react-google-maps';
import { Line, LineChart, ResponsiveContainer } from 'recharts';
import { api } from '../lib/api';

interface RiskAlert {
  id: string;
  timestamp: string;
  actorId: string;
  actorRole: string;
  action: string;
  status: 'SUCCESS' | 'FAILED' | 'BLOCKED';
  riskSensitivity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  eventType: string;
  traceId?: string;
  details?: string;
}

interface GeoRiskHeatmapProps {
  alerts: RiskAlert[];
}

type ZoneStatus = 'HEALTHY' | 'WATCH' | 'DEGRADED' | 'CRITICAL_OVERLOAD';

type ZoneDriver = {
  code: string;
  count: number;
  score: number;
  weight?: number;
};

type ComplianceNodeBucket = {
  zoneId: string;
  bucketIndex: number;
  bucketStart: string;
  bucketEnd: string;
  riskDensity: number;
  status: ZoneStatus;
  drivers: ZoneDriver[];
  counts: Record<string, number>;
};

type ComplianceNodeZone = {
  id: string;
  name: string;
  provider: string;
  role: string;
  baseUrl?: string;
  healthEndpoint?: string;
  regionCode: string;
  jurisdiction: string;
  coordinates: { lat: number; lng: number };
  competencies: string[];
  baseRisk: number;
  currentRiskDensity: number;
  currentStatus: ZoneStatus;
  maxRiskDensity: number;
  criticalBucketCount: number;
  topDrivers: ZoneDriver[];
};

type ComplianceNodeResponse = {
  generatedAt: string;
  windowHours: number;
  bucketHours: number;
  bucketCount: number;
  zones: ComplianceNodeZone[];
  timeline: Record<string, ComplianceNodeBucket[]>;
};

type HoveredCell = {
  zoneId: string;
  slot: string;
  riskDensity: number;
  status: ZoneStatus;
  drivers: ZoneDriver[];
  counts: Record<string, number>;
};

type NetworkTrace = {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  description: string;
};

type MapLayer = 'infrastructure' | 'transactions';

type TransactionGeoRegion = {
  key: string;
  countryCode?: string | null;
  region?: string | null;
  regionCode?: string | null;
  city?: string | null;
  transactionCount?: number;
  riskSignalCount?: number;
  alertCount?: number;
  avgRiskScore?: number;
  maxRiskScore?: number;
  totalAmount?: number;
  currencies?: string[];
  sources?: string[];
  intensity?: number;
  severity?: string;
};

type LiveGeoPoint = {
  id: string;
  transactionId?: string;
  status?: string | null;
  type?: string | null;
  amount?: number;
  currency?: string | null;
  countryCode?: string | null;
  region?: string | null;
  city?: string | null;
  latitude: number;
  longitude: number;
  riskScore?: number;
  severity?: string;
  createdAt?: string | null;
};

const API_KEY =
  (import.meta as any).env?.VITE_GOOGLE_MAPS_PLATFORM_KEY ||
  (globalThis as any).GOOGLE_MAPS_PLATFORM_KEY ||
  '';

const hasValidKey = Boolean(API_KEY) && API_KEY !== 'YOUR_API_KEY' && API_KEY !== 'MY_GOOGLE_MAPS_PLATFORM_KEY';

const NETWORK_TRACES: NetworkTrace[] = [
  {
    id: 'primary-secondary',
    fromNodeId: 'ORBI-PRIMARY-CORE',
    toNodeId: 'ORBI-SECONDARY-HOST',
    description: 'Primary host domain to secondary host continuity corridor',
  },
  {
    id: 'primary-gateway',
    fromNodeId: 'ORBI-PRIMARY-CORE',
    toNodeId: 'ORBI-GATEWAY-EDGE',
    description: 'Core money movement to gateway/provider edge',
  },
  {
    id: 'primary-ledger',
    fromNodeId: 'ORBI-PRIMARY-CORE',
    toNodeId: 'ORBI-LEDGER-AUTHORITY',
    description: 'Core API to ledger and audit authority',
  },
  {
    id: 'gateway-provider',
    fromNodeId: 'ORBI-GATEWAY-EDGE',
    toNodeId: 'ORBI-PROVIDER-RAILS',
    description: 'Gateway edge to external provider rails',
  },
  {
    id: 'admin-ledger',
    fromNodeId: 'ORBI-ADMIN-OPS',
    toNodeId: 'ORBI-LEDGER-AUTHORITY',
    description: 'Admin control plane to audit and ledger authority',
  },
];

const fallbackData: ComplianceNodeResponse = {
  generatedAt: new Date().toISOString(),
  windowHours: 24,
  bucketHours: 2,
  bucketCount: 12,
  zones: [
    {
      id: 'ORBI-PRIMARY-CORE',
      name: 'Primary Host Domain',
      provider: 'primary-core',
      role: 'core_api_primary',
      baseUrl: 'https://api.orbifinancial.com',
      healthEndpoint: 'https://api.orbifinancial.com/health',
      regionCode: 'primary-custom-domain',
      jurisdiction: 'ORBI_CONTROLLED',
      coordinates: { lat: -6.7924, lng: 39.2083 },
      competencies: ['transaction_preview', 'transaction_settlement', 'admin_api', 'risk_enforcement'],
      baseRisk: 25,
      currentRiskDensity: 25,
      currentStatus: 'HEALTHY',
      maxRiskDensity: 25,
      criticalBucketCount: 0,
      topDrivers: [],
    },
    {
      id: 'ORBI-SECONDARY-HOST',
      name: 'Secondary Host',
      provider: 'secondary-host',
      role: 'core_api_secondary',
      baseUrl: 'https://go-api.orbifinancial.com',
      healthEndpoint: 'https://go-api.orbifinancial.com/health',
      regionCode: 'secondary-managed-host',
      jurisdiction: 'ORBI_CONTROLLED',
      coordinates: { lat: 41.2619, lng: -95.8608 },
      competencies: ['secondary_core_api', 'safe_read_failover', 'deployment_redundancy'],
      baseRisk: 15,
      currentRiskDensity: 15,
      currentStatus: 'HEALTHY',
      maxRiskDensity: 15,
      criticalBucketCount: 0,
      topDrivers: [],
    },
    {
      id: 'ORBI-GATEWAY-EDGE',
      name: 'Gateway Edge',
      provider: 'gateway',
      role: 'gateway_edge',
      baseUrl: 'https://gateway.orbifinancial.com',
      healthEndpoint: 'https://gateway.orbifinancial.com/health',
      regionCode: 'edge-global',
      jurisdiction: 'GLOBAL',
      coordinates: { lat: 40.7128, lng: -74.006 },
      competencies: ['payment_gateway', 'provider_webhooks', 'external_settlement'],
      baseRisk: 35,
      currentRiskDensity: 35,
      currentStatus: 'WATCH',
      maxRiskDensity: 35,
      criticalBucketCount: 0,
      topDrivers: [],
    },
    {
      id: 'ORBI-LEDGER-AUTHORITY',
      name: 'Ledger Authority',
      provider: 'supabase',
      role: 'ledger_authority',
      regionCode: 'managed-postgres',
      jurisdiction: 'DATA_AUTHORITY',
      coordinates: { lat: 51.5072, lng: -0.1276 },
      competencies: ['ledger_truth', 'audit_trail', 'wallet_balances', 'reconciliation'],
      baseRisk: 30,
      currentRiskDensity: 30,
      currentStatus: 'HEALTHY',
      maxRiskDensity: 30,
      criticalBucketCount: 0,
      topDrivers: [],
    },
    {
      id: 'ORBI-ADMIN-OPS',
      name: 'Admin Operations',
      provider: 'admin',
      role: 'admin_ops',
      regionCode: 'operator-control',
      jurisdiction: 'CONTROL_PLANE',
      coordinates: { lat: -6.7924, lng: 39.2083 },
      competencies: ['staff_activity', 'kyc_review', 'configuration_changes', 'audit_review'],
      baseRisk: 20,
      currentRiskDensity: 20,
      currentStatus: 'HEALTHY',
      maxRiskDensity: 20,
      criticalBucketCount: 0,
      topDrivers: [],
    },
    {
      id: 'ORBI-PROVIDER-RAILS',
      name: 'Provider Rails',
      provider: 'external',
      role: 'provider_rails',
      regionCode: 'provider-network',
      jurisdiction: 'EXTERNAL',
      coordinates: { lat: -6.369, lng: 34.8888 },
      competencies: ['mobile_money', 'bank_rails', 'provider_routing', 'provider_anomalies'],
      baseRisk: 32,
      currentRiskDensity: 32,
      currentStatus: 'HEALTHY',
      maxRiskDensity: 32,
      criticalBucketCount: 0,
      topDrivers: [],
    },
  ],
  timeline: {},
};

const makeFallbackTimeline = (zones: ComplianceNodeZone[]) => {
  const now = Date.now();
  const bucketMs = 2 * 60 * 60 * 1000;
  const start = now - 24 * 60 * 60 * 1000;

  return Object.fromEntries(
    zones.map((zone) => [
      zone.id,
      Array.from({ length: 12 }, (_, index) => ({
        zoneId: zone.id,
        bucketIndex: index,
        bucketStart: new Date(start + index * bucketMs).toISOString(),
        bucketEnd: new Date(start + (index + 1) * bucketMs).toISOString(),
        riskDensity: zone.baseRisk,
        status: zone.currentStatus,
        drivers: [],
        counts: {},
      })),
    ]),
  );
};

fallbackData.timeline = makeFallbackTimeline(fallbackData.zones);

const statusLabel = (status: ZoneStatus) => {
  if (status === 'CRITICAL_OVERLOAD') return 'Critical Overload';
  if (status === 'DEGRADED') return 'Degraded';
  if (status === 'WATCH') return 'Watch';
  return 'Healthy';
};

const statusTone = (score: number) => {
  if (score >= 75) return {
    label: 'Critical Overload',
    marker: 'bg-red-500 shadow-[0_0_14px_rgba(239,68,68,0.75)]',
    badge: 'text-red-400 border-red-500/20 bg-red-950/20',
    map: '#ef4444',
  };
  if (score >= 60) return {
    label: 'Degraded',
    marker: 'bg-orange-500 shadow-[0_0_12px_rgba(249,115,22,0.6)]',
    badge: 'text-orange-400 border-orange-500/20 bg-orange-950/20',
    map: '#f97316',
  };
  if (score >= 35) return {
    label: 'Watch',
    marker: 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]',
    badge: 'text-amber-400 border-amber-500/20 bg-amber-950/20',
    map: '#f59e0b',
  };
  return {
    label: 'Healthy',
    marker: 'bg-emerald-500',
    badge: 'text-emerald-400 border-emerald-500/20 bg-emerald-950/20',
    map: '#10b981',
  };
};

const formatSlot = (bucket: ComplianceNodeBucket) => {
  const start = new Date(bucket.bucketStart);
  const end = new Date(bucket.bucketEnd);
  const startHour = String(start.getHours()).padStart(2, '0');
  const endHour = String(end.getHours()).padStart(2, '0');
  return `${startHour}-${endHour}`;
};

const driverLabel = (code: string) => code
  .toLowerCase()
  .split('_')
  .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
  .join(' ');

function MapPolyline({ from, to, color, weight, opacity, animate = false }: {
  key?: string;
  from: { lat: number; lng: number };
  to: { lat: number; lng: number };
  color: string;
  weight: number;
  opacity: number;
  animate?: boolean;
}) {
  const map = useMap();

  useEffect(() => {
    const googleMaps = (globalThis as any).google?.maps;
    if (!map || !googleMaps) return;

    const polyline = new googleMaps.Polyline({
      path: [from, to],
      geodesic: true,
      strokeColor: color,
      strokeOpacity: opacity,
      strokeWeight: weight,
      icons: animate ? [{
        icon: {
          path: googleMaps.SymbolPath.CIRCLE,
          fillColor: color,
          fillOpacity: 1,
          scale: weight + 1,
          strokeColor: '#000000',
          strokeWeight: 1,
        },
        offset: '0%',
      }] : undefined,
    });

    polyline.setMap(map);
    let animationFrame = 0;

    if (animate) {
      let count = 0;
      const animateIcon = () => {
        count = (count + 0.8) % 100;
        const icons = polyline.get('icons');
        if (icons?.[0]) {
          icons[0].offset = `${count}%`;
          polyline.set('icons', icons);
        }
        animationFrame = requestAnimationFrame(animateIcon);
      };
      animateIcon();
    }

    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
      polyline.setMap(null);
    };
  }, [animate, color, from, map, opacity, to, weight]);

  return null;
}

export function GeoRiskHeatmap({ alerts }: GeoRiskHeatmapProps) {
  const [riskData, setRiskData] = useState<ComplianceNodeResponse>(fallbackData);
  const [mapLayer, setMapLayer] = useState<MapLayer>('infrastructure');
  const [geoRegions, setGeoRegions] = useState<TransactionGeoRegion[]>([]);
  const [liveGeoPoints, setLiveGeoPoints] = useState<LiveGeoPoint[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [geoLoadError, setGeoLoadError] = useState<string | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [hoveredCell, setHoveredCell] = useState<HoveredCell | null>(null);
  const [mapCenter, setMapCenter] = useState({ lat: 16, lng: -18 });
  const [mapZoom, setMapZoom] = useState(2);
  const [mapType, setMapType] = useState('hybrid');
  const [traceMode, setTraceMode] = useState<'all' | 'high-risk' | 'none'>('all');
  const [showTrendLine, setShowTrendLine] = useState(true);

  const loadNodeRisk = (silent = false) => {
    if (silent) setIsRefreshing(true);
    else setIsLoading(true);
    if (!silent) setLoadError(null);

    api.admin.audit.complianceNodeRiskDensity({ windowHours: 24, bucketHours: 2 })
      .then((res) => {
        const data = res.data as ComplianceNodeResponse | undefined;
        if (data?.zones?.length) setRiskData(data);
        else setRiskData(fallbackData);
      })
      .catch((error: any) => {
        if (!silent) setRiskData(fallbackData);
        setLoadError(error?.message || 'Compliance Node Zone data is temporarily unavailable.');
      })
      .finally(() => {
        if (silent) setIsRefreshing(false);
        else setIsLoading(false);
      });
  };

  const loadTransactionGeo = (silent = false) => {
    if (!silent) setGeoLoadError(null);

    Promise.all([
      api.admin.audit.geoHeatmap({ days: 7, countryCode: 'TZ', minRiskScore: 0, limit: 2000 }),
      api.admin.audit.liveGeo({ minutes: 180, countryCode: 'TZ', precision: 'city', minRiskScore: 0, limit: 250 }),
    ])
      .then(([heatmap, live]) => {
        const heatmapData = (heatmap.data || {}) as any;
        const liveData = (live.data || {}) as any;
        setGeoRegions(Array.isArray(heatmapData.regions) ? heatmapData.regions : []);
        setLiveGeoPoints(Array.isArray(liveData.points) ? liveData.points : []);
      })
      .catch((error: any) => {
        if (!silent) {
          setGeoRegions([]);
          setLiveGeoPoints([]);
        }
        setGeoLoadError(error?.message || 'Transaction geo-risk data is temporarily unavailable.');
      });
  };

  useEffect(() => {
    loadNodeRisk();
    loadTransactionGeo();
  }, []);

  const zones = riskData.zones;
  const selectedZone = zones.find((zone) => zone.id === selectedZoneId);
  const selectedTimeline = selectedZone ? riskData.timeline[selectedZone.id] || [] : [];
  const selectedCurrentBucket = selectedTimeline[selectedTimeline.length - 1];

  const trendData = useMemo(() => {
    const buckets = selectedZone ? selectedTimeline : Object.values(riskData.timeline)[0] || [];
    return buckets.map((bucket) => ({
      time: formatSlot(bucket),
      risk: selectedZone ? bucket.riskDensity : Math.round(
        zones.reduce((sum, zone) => {
          const zoneBucket = riskData.timeline[zone.id]?.[bucket.bucketIndex];
          return sum + (zoneBucket?.riskDensity || zone.baseRisk);
        }, 0) / Math.max(1, zones.length),
      ),
    }));
  }, [riskData.timeline, selectedTimeline, selectedZone, zones]);

  useEffect(() => {
    if (mapLayer === 'transactions') {
      setMapCenter({ lat: -6.369, lng: 34.8888 });
      setMapZoom(5);
      return;
    }

    if (!selectedZone) {
      setMapCenter({ lat: 16, lng: -18 });
      setMapZoom(2);
      return;
    }

    setMapCenter(selectedZone.coordinates);
    setMapZoom(5);
  }, [mapLayer, selectedZone]);

  const getTraceStyle = (trace: NetworkTrace) => {
    const fromNode = zones.find((zone) => zone.id === trace.fromNodeId);
    const toNode = zones.find((zone) => zone.id === trace.toNodeId);
    if (!fromNode || !toNode) {
      return { shouldRender: false, color: '#3b82f6', weight: 1.5, opacity: 0.5, animate: false, from: { lat: 0, lng: 0 }, to: { lat: 0, lng: 0 } };
    }

    const maxScore = Math.max(fromNode.currentRiskDensity, toNode.currentRiskDensity);
    const highRisk = maxScore >= 35;
    const critical = maxScore >= 75;
    const shouldRender = traceMode === 'all' || (traceMode === 'high-risk' && highRisk);

    return {
      shouldRender,
      color: critical ? '#ef4444' : highRisk ? '#f59e0b' : '#3b82f6',
      weight: critical ? 3 : highRisk ? 2.2 : 1.5,
      opacity: critical ? 0.9 : highRisk ? 0.75 : 0.5,
      animate: highRisk,
      from: fromNode.coordinates,
      to: toNode.coordinates,
    };
  };

  const activeIncidents = zones.reduce((sum, zone) => sum + (zone.topDrivers?.reduce((inner, driver) => inner + driver.count, 0) || 0), 0);
  const criticalZones = zones.filter((zone) => zone.currentStatus === 'CRITICAL_OVERLOAD').length;

  return (
    <div id="geo-risk-heatmap-container" className="bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] rounded-2xl overflow-hidden shadow-xl mb-8 p-6">
      <div className="flex flex-wrap items-center justify-between border-b border-[var(--color-orbi-border)] pb-5 gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <Globe className="w-5 h-5 text-[var(--color-orbi-accent)]" />
            <h2 className="text-sm font-bold uppercase tracking-widest text-[var(--color-orbi-text)] font-display">
              Compliance Node Zone Risk Density
            </h2>
          </div>
          <p className="text-xs text-[var(--color-orbi-text-muted)] mt-1.5">
            Real infrastructure risk across Primary Host Domain, Secondary Host, Gateway, Ledger, Admin Ops, and Provider Rails.
          </p>
          <p className="text-[11px] text-[var(--color-orbi-text-muted)] mt-1">
            Infrastructure traces show host continuity. Transaction Risk shows aggregated customer/device geography and never exposes raw GPS unless the audited live layer is authorized.
          </p>
          {loadError && (
            <p className="text-xs text-[var(--color-orbi-warning)] mt-1.5 font-mono bg-[var(--color-orbi-warning)]/10 inline-block px-2 py-0.5 rounded border border-[var(--color-orbi-warning)]/20">
              {loadError} Showing local fallback topology.
            </p>
          )}
          {!hasValidKey && (
            <p className="text-xs text-[var(--color-orbi-warning)] mt-1.5 font-mono bg-[var(--color-orbi-warning)]/10 inline-block px-2 py-0.5 rounded border border-[var(--color-orbi-warning)]/20">
              Configure VITE_GOOGLE_MAPS_PLATFORM_KEY to enable live map rendering.
            </p>
          )}
          {mapLayer === 'transactions' && geoLoadError && (
            <p className="text-xs text-[var(--color-orbi-warning)] mt-1.5 font-mono bg-[var(--color-orbi-warning)]/10 inline-block px-2 py-0.5 rounded border border-[var(--color-orbi-warning)]/20">
              {geoLoadError}
            </p>
          )}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono">
          <button
            onClick={() => loadNodeRisk()}
            className="px-3 py-1.5 rounded-lg border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] hover:border-[var(--color-orbi-accent)]/50 transition-colors flex items-center gap-2"
          >
            <RefreshCw className={clsx('w-3.5 h-3.5', (isLoading || isRefreshing) && 'animate-spin')} />
            Refresh
          </button>
          <div className="flex items-center gap-2 bg-[var(--color-orbi-surface)]/60 px-2.5 py-1 rounded border border-[var(--color-orbi-border)]">
            <span className={clsx('w-1.5 h-1.5 rounded-full', hasValidKey ? 'bg-emerald-500 animate-pulse' : 'bg-amber-400')} />
            <span className="text-[10px] text-[var(--color-orbi-text-muted)] font-bold uppercase">
              {hasValidKey ? 'GOOGLE MAPS ACTIVE' : 'VECTOR FALLBACK'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mt-5 p-3 rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/30">
        <div>
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">Map Layer</div>
          <div className="text-xs text-[var(--color-orbi-text-muted)] mt-1">
            {mapLayer === 'infrastructure'
              ? 'Server/control-plane host locations and continuity traces.'
              : 'Aggregated transaction risk by Tanzania region plus audited live points when available.'}
          </div>
        </div>
        <div className="flex rounded-lg overflow-hidden border border-[var(--color-orbi-border)]">
          <button
            type="button"
            onClick={() => setMapLayer('infrastructure')}
            className={clsx('px-3 py-2 text-[10px] uppercase tracking-widest font-bold transition-colors', mapLayer === 'infrastructure' ? 'bg-[var(--color-orbi-accent)] text-black' : 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]')}
          >
            Infrastructure Hosts
          </button>
          <button
            type="button"
            onClick={() => setMapLayer('transactions')}
            className={clsx('px-3 py-2 text-[10px] uppercase tracking-widest font-bold transition-colors border-l border-[var(--color-orbi-border)]', mapLayer === 'transactions' ? 'bg-[var(--color-orbi-accent)] text-black' : 'bg-[var(--color-orbi-surface)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)]')}
          >
            Transaction Risk
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mt-5">
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{mapLayer === 'transactions' ? 'Risk Regions' : 'Active Zones'}</div>
          <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-1">{mapLayer === 'transactions' ? geoRegions.length : zones.length}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{mapLayer === 'transactions' ? 'Live Geo Points' : 'Critical Zones'}</div>
          <div className="text-2xl font-mono text-red-400 mt-1">{mapLayer === 'transactions' ? liveGeoPoints.length : criticalZones}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">{mapLayer === 'transactions' ? 'Risk Signals' : 'Risk Drivers'}</div>
          <div className="text-2xl font-mono text-[var(--color-orbi-text)] mt-1">{mapLayer === 'transactions' ? geoRegions.reduce((sum, region) => sum + Number(region.riskSignalCount || 0), 0) : activeIncidents}</div>
        </div>
        <div className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-bg)]/40 p-4">
          <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold">Generated</div>
          <div className="text-xs font-mono text-[var(--color-orbi-text)] mt-2">{new Date(riskData.generatedAt).toLocaleTimeString()}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 pt-5">
        <div className="xl:col-span-8 space-y-5">
          <div className="relative h-[330px] bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-xl overflow-hidden flex items-center justify-center">
            {hasValidKey ? (
              <APIProvider apiKey={API_KEY} version="weekly">
                <Map
                  center={mapCenter}
                  zoom={mapZoom}
                  onCenterChanged={(e) => setMapCenter(e.detail.center)}
                  onZoomChanged={(e) => setMapZoom(e.detail.zoom)}
                  mapId="ORBI_SECURITY_MAP"
                  mapTypeId={mapType}
                  disableDefaultUI
                  gestureHandling="cooperative"
                  style={{ width: '100%', height: '100%' }}
                >
                  {mapLayer === 'infrastructure' && NETWORK_TRACES.map((trace) => {
                    const style = getTraceStyle(trace);
                    if (!style.shouldRender || traceMode === 'none') return null;
                    return (
                      <MapPolyline
                        key={trace.id}
                        from={style.from}
                        to={style.to}
                        color={style.color}
                        weight={style.weight}
                        opacity={style.opacity}
                        animate={style.animate}
                      />
                    );
                  })}

                  {mapLayer === 'infrastructure' && zones.map((zone) => {
                    const tone = statusTone(zone.currentRiskDensity);
                    const isSelected = selectedZoneId === zone.id;
                    return (
                      <AdvancedMarker
                        key={zone.id}
                        position={zone.coordinates}
                        onClick={() => setSelectedZoneId(isSelected ? null : zone.id)}
                        title={`${zone.name}: ${zone.currentRiskDensity}%`}
                      >
                        <Pin
                          background={tone.map}
                          borderColor="#121214"
                          glyphColor="#ffffff"
                          scale={isSelected ? 1.35 : 1}
                        />
                      </AdvancedMarker>
                    );
                  })}
                  {mapLayer === 'transactions' && liveGeoPoints.map((point) => {
                    const riskScore = Number(point.riskScore || 0);
                    const tone = statusTone(riskScore);
                    return (
                      <AdvancedMarker
                        key={point.id}
                        position={{ lat: Number(point.latitude), lng: Number(point.longitude) }}
                        title={`${point.city || point.region || point.countryCode || 'Geo point'}: ${riskScore}%`}
                      >
                        <Pin
                          background={tone.map}
                          borderColor="#121214"
                          glyphColor="#ffffff"
                          scale={riskScore >= 75 ? 1.25 : 0.95}
                        />
                      </AdvancedMarker>
                    );
                  })}
                </Map>
              </APIProvider>
            ) : (
              <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,_rgba(59,130,246,0.08),_transparent_70%)]">
                <div className="absolute inset-0 opacity-[0.08]" style={{ backgroundImage: 'linear-gradient(var(--color-orbi-border) 1px, transparent 1px), linear-gradient(90deg, var(--color-orbi-border) 1px, transparent 1px)', backgroundSize: '32px 32px' }} />
                {mapLayer === 'infrastructure' && zones.map((zone, index) => {
                  const tone = statusTone(zone.currentRiskDensity);
                  const x = 14 + (index % 3) * 34;
                  const y = 22 + Math.floor(index / 3) * 40;
                  return (
                    <button
                      key={zone.id}
                      onClick={() => setSelectedZoneId(selectedZoneId === zone.id ? null : zone.id)}
                      className="absolute -translate-x-1/2 -translate-y-1/2 group"
                      style={{ left: `${x}%`, top: `${y}%` }}
                    >
                      <span className={clsx('block w-4 h-4 rounded-full border border-black/40', tone.marker)} />
                      <span className="absolute top-5 left-1/2 -translate-x-1/2 whitespace-nowrap text-[9px] font-mono text-[var(--color-orbi-text-muted)] group-hover:text-[var(--color-orbi-text)]">
                        {zone.name}
                      </span>
                    </button>
                  );
                })}
                {mapLayer === 'transactions' && (
                  <div className="absolute inset-0 p-5 overflow-auto">
                    <div className="text-[10px] uppercase tracking-widest text-[var(--color-orbi-text-muted)] font-bold mb-3">
                      Transaction Risk Regions
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {(geoRegions.length ? geoRegions : [{
                        key: 'empty',
                        countryCode: 'TZ',
                        region: 'No live regions yet',
                        transactionCount: 0,
                        riskSignalCount: 0,
                        intensity: 0,
                      }]).slice(0, 8).map((region) => {
                        const intensity = Number(region.intensity || 0);
                        const tone = statusTone(intensity);
                        return (
                          <div key={region.key} className="rounded-xl border border-[var(--color-orbi-border)] bg-[var(--color-orbi-surface)]/75 p-3">
                            <div className="flex items-center justify-between gap-2">
                              <div className="text-xs font-bold text-[var(--color-orbi-text)] truncate">{region.region || region.city || region.countryCode || 'Unknown Region'}</div>
                              <span className={clsx('text-[9px] uppercase tracking-widest px-2 py-0.5 rounded border', tone.badge)}>{intensity}%</span>
                            </div>
                            <div className="mt-2 grid grid-cols-3 gap-2 text-[10px] font-mono text-[var(--color-orbi-text-muted)]">
                              <span>{Number(region.transactionCount || 0)} tx</span>
                              <span>{Number(region.riskSignalCount || 0)} risk</span>
                              <span>{Number(region.alertCount || 0)} alerts</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="absolute top-4 left-4 flex gap-2 z-30">
              <button
                onClick={() => setTraceMode('all')}
                className={clsx('px-2.5 py-1 rounded text-[10px] uppercase font-bold border transition-colors', traceMode === 'all' ? 'border-[var(--color-orbi-accent)] text-[var(--color-orbi-accent)] bg-[var(--color-orbi-accent)]/10' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface)]/80')}
              >
                All Traces
              </button>
              <button
                onClick={() => setTraceMode('high-risk')}
                className={clsx('px-2.5 py-1 rounded text-[10px] uppercase font-bold border transition-colors', traceMode === 'high-risk' ? 'border-amber-500 text-amber-400 bg-amber-500/10' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface)]/80')}
              >
                Risk Only
              </button>
              <button
                onClick={() => setTraceMode('none')}
                className={clsx('px-2.5 py-1 rounded text-[10px] uppercase font-bold border transition-colors', traceMode === 'none' ? 'border-zinc-400 text-zinc-300 bg-white/5' : 'border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] bg-[var(--color-orbi-surface)]/80')}
              >
                Off
              </button>
            </div>

            {hasValidKey && (
              <div className="absolute top-4 right-4 flex flex-col gap-1.5 z-30">
                <button
                  type="button"
                  onClick={() => setMapZoom((prev) => Math.min(18, prev + 1))}
                  className="w-8 h-8 rounded-lg bg-[var(--color-orbi-surface)]/80 hover:bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-accent)] flex items-center justify-center shadow-lg"
                  title="Zoom In"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setMapZoom((prev) => Math.max(1, prev - 1))}
                  className="w-8 h-8 rounded-lg bg-[var(--color-orbi-surface)]/80 hover:bg-[var(--color-orbi-surface)] border border-[var(--color-orbi-border)] text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-accent)] flex items-center justify-center shadow-lg"
                  title="Zoom Out"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="text-center bg-[var(--color-orbi-surface)]/90 border border-[var(--color-orbi-border)] py-1 px-1.5 rounded text-[8px] text-[var(--color-orbi-text-muted)] font-mono shadow">
                  Z: {mapZoom}
                </div>
              </div>
            )}

            {hasValidKey && mapLayer === 'infrastructure' && (
              <div className="absolute bottom-4 right-4 flex bg-[var(--color-orbi-surface)]/90 border border-[var(--color-orbi-border)] rounded overflow-hidden z-30">
                <button
                  onClick={() => setMapType('hybrid')}
                  className={clsx('px-2.5 py-1 text-[10px] uppercase font-bold flex items-center gap-1.5 transition-colors', mapType === 'hybrid' ? 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]' : 'text-[var(--color-orbi-text-muted)]')}
                >
                  <Layers className="w-3 h-3" />
                  Satellite
                </button>
                <button
                  onClick={() => setMapType('roadmap')}
                  className={clsx('px-2.5 py-1 text-[10px] uppercase font-bold flex items-center gap-1.5 transition-colors border-l border-[var(--color-orbi-border)]', mapType === 'roadmap' ? 'bg-[var(--color-orbi-bg)] text-[var(--color-orbi-text)]' : 'text-[var(--color-orbi-text-muted)]')}
                >
                  <MapIcon className="w-3 h-3" />
                  Map
                </button>
              </div>
            )}
          </div>

          <div className="border border-[var(--color-orbi-border)] rounded-xl bg-[var(--color-orbi-surface)]/20 overflow-x-auto">
            <div className="min-w-[760px] p-4">
              <div className="grid grid-cols-[180px_repeat(12,minmax(38px,1fr))] gap-1 mb-2">
                <div className="text-[10px] font-bold text-[var(--color-orbi-text-muted)] uppercase tracking-wider pl-1">Compliance Node Zone</div>
                {(riskData.timeline[zones[0]?.id] || []).map((bucket) => (
                  <div key={bucket.bucketIndex} className="text-center text-[9px] font-mono text-[var(--color-orbi-text-muted)] font-medium">
                    {formatSlot(bucket)}h
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                {zones.map((zone) => {
                  const tone = statusTone(zone.currentRiskDensity);
                  const timeline = riskData.timeline[zone.id] || [];
                  return (
                    <div
                      key={zone.id}
                      className={clsx('grid grid-cols-[180px_repeat(12,minmax(38px,1fr))] gap-1 items-center py-1.5 rounded-lg px-1 transition-all', selectedZoneId === zone.id ? 'bg-white/[0.02] border border-[var(--color-orbi-border)]' : 'border border-transparent')}
                    >
                      <button
                        onClick={() => setSelectedZoneId(selectedZoneId === zone.id ? null : zone.id)}
                        className="text-left pl-1 cursor-pointer focus:outline-none group"
                      >
                        <div className="text-xs font-semibold text-[var(--color-orbi-text)] tracking-wide truncate flex items-center gap-1.5 group-hover:text-[var(--color-orbi-accent)]">
                          <span className={clsx('w-1.5 h-1.5 rounded-full', tone.marker)} />
                          <span className="truncate">{zone.name}</span>
                        </div>
                        <div className="text-[9px] font-mono text-[var(--color-orbi-text-muted)] tracking-tight">
                          {zone.regionCode} | {zone.currentRiskDensity}% | {zone.currentStatus}
                        </div>
                      </button>

                      {timeline.map((bucket) => {
                        const cellTone = statusTone(bucket.riskDensity);
                        const bgClass = bucket.riskDensity >= 75
                          ? 'bg-red-500/20 border-red-500/40 hover:border-red-400/80 shadow-[inset_0_0_6px_rgba(239,68,68,0.2)]'
                          : bucket.riskDensity >= 60
                            ? 'bg-orange-500/20 border-orange-500/35 hover:border-orange-400/80'
                            : bucket.riskDensity >= 35
                              ? 'bg-amber-500/20 border-amber-500/35 hover:border-amber-400/80'
                              : 'bg-[var(--color-orbi-surface)] border-zinc-900/40 hover:border-[var(--color-orbi-border)]';

                        return (
                          <div
                            key={bucket.bucketIndex}
                            onMouseEnter={() => setHoveredCell({
                              zoneId: zone.id,
                              slot: formatSlot(bucket),
                              riskDensity: bucket.riskDensity,
                              status: bucket.status,
                              drivers: bucket.drivers,
                              counts: bucket.counts || {},
                            })}
                            onMouseLeave={() => setHoveredCell(null)}
                            onClick={() => setSelectedZoneId(selectedZoneId === zone.id ? null : zone.id)}
                            title={`${zone.name} ${formatSlot(bucket)}h: ${bucket.riskDensity}% ${cellTone.label}`}
                            className={clsx('h-7 rounded border transition-all duration-500 ease-in-out cursor-pointer relative', bgClass, hoveredCell?.zoneId === zone.id && hoveredCell?.slot === formatSlot(bucket) ? 'ring-2 ring-white/20 scale-105 z-10' : '')}
                          />
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="xl:col-span-4 flex flex-col justify-between border border-[var(--color-orbi-border)] rounded-xl bg-[var(--color-orbi-surface)]/25 p-5 relative min-h-[330px]">
          {hoveredCell ? (
            <div className="space-y-4 animate-fade-in">
              <div className="flex items-center gap-2 justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-text-muted)]">Cell Metrics Inspector</span>
                <span className="px-2 py-0.5 bg-[var(--color-orbi-bg)] text-[9px] font-mono text-[var(--color-orbi-text-muted)] rounded">
                  {hoveredCell.slot}h
                </span>
              </div>
              <div>
                <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] tracking-wide">
                  {zones.find((zone) => zone.id === hoveredCell.zoneId)?.name}
                </h3>
                <p className="text-[10px] text-[var(--color-orbi-text-muted)] font-mono mt-1 font-semibold">
                  Zone Code: {hoveredCell.zoneId}
                </p>
              </div>
              <div className="bg-[var(--color-orbi-surface)]/60 rounded-lg p-3 border border-[var(--color-orbi-border)] flex justify-between items-center">
                <div>
                  <div className="text-[9px] font-bold text-[var(--color-orbi-text-muted)] uppercase">Risk Density Load</div>
                  <div className="text-xl font-mono text-[var(--color-orbi-text)] font-semibold mt-0.5">{hoveredCell.riskDensity}%</div>
                </div>
                <span className={clsx('text-[10px] uppercase tracking-wider font-bold px-2 py-1 rounded border', statusTone(hoveredCell.riskDensity).badge)}>
                  {statusLabel(hoveredCell.status)}
                </span>
              </div>
              <div className="space-y-2">
                <div className="text-[10px] uppercase font-bold text-[var(--color-orbi-text-muted)] tracking-wider">Top Drivers</div>
                {hoveredCell.drivers.length > 0 ? hoveredCell.drivers.slice(0, 5).map((driver) => (
                  <div key={`${driver.code}-${driver.score}`} className="flex items-center justify-between text-[10px] bg-[var(--color-orbi-bg)] border border-[var(--color-orbi-border)] rounded-lg px-2 py-1.5">
                    <span className="text-[var(--color-orbi-text)]">{driverLabel(driver.code)}</span>
                    <span className="font-mono text-[var(--color-orbi-text-muted)]">{driver.count}x / +{driver.score}</span>
                  </div>
                )) : (
                  <p className="text-[11px] text-[var(--color-orbi-text-muted)] leading-relaxed">
                    No elevated drivers in this bucket. Baseline zone risk is normal.
                  </p>
                )}
              </div>
            </div>
          ) : selectedZone ? (
            <div className="space-y-4 animate-fade-in font-sans">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold uppercase tracking-widest text-[var(--color-orbi-accent)] flex items-center gap-1.5 font-sans">
                  <span className={clsx('w-2 h-2 rounded-full', statusTone(selectedZone.currentRiskDensity).marker)} />
                  Active Node Monitor
                </span>
                <button
                  onClick={() => setSelectedZoneId(null)}
                  className="text-zinc-[400] hover:text-[var(--color-orbi-text)] text-[10px] font-mono hover:underline cursor-pointer"
                >
                  Clear Selection
                </button>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[var(--color-orbi-text)] tracking-wide">{selectedZone.name}</h3>
                <p className="text-[10px] font-mono text-[var(--color-orbi-text-muted)] mt-0.5">
                  {selectedZone.id} | {selectedZone.regionCode} | {selectedZone.jurisdiction}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div className="bg-[var(--color-orbi-surface)]/50 border border-[var(--color-orbi-border)] p-2.5 rounded-lg text-center">
                  <div className="text-[9px] uppercase text-[var(--color-orbi-text-muted)] font-bold">Current Risk</div>
                  <div className="text-lg font-mono font-medium text-[var(--color-orbi-text)] mt-0.5">{selectedZone.currentRiskDensity}%</div>
                </div>
                <div className="bg-[var(--color-orbi-surface)]/50 border border-[var(--color-orbi-border)] p-2.5 rounded-lg text-center">
                  <div className="text-[9px] uppercase text-[var(--color-orbi-text-muted)] font-bold">Peak 24h</div>
                  <div className="text-lg font-mono font-medium text-[var(--color-orbi-text)] mt-0.5">{selectedZone.maxRiskDensity}%</div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[10px] uppercase font-bold text-[var(--color-orbi-text-muted)] tracking-wider">Zone Responsibility</div>
                <p className="text-[11px] text-[var(--color-orbi-text-muted)] leading-relaxed">
                  {selectedZone.role.replace(/_/g, ' ')} operated by {selectedZone.provider}. {selectedZone.baseUrl ? `Endpoint: ${selectedZone.baseUrl}.` : 'Internal authority zone.'}
                </p>
                <div className="text-[10px] text-[var(--color-orbi-text-muted)] font-semibold font-mono flex flex-wrap gap-1.5 pt-1">
                  {selectedZone.competencies.map((item) => (
                    <span key={item} className="px-1.5 py-0.5 bg-[var(--color-orbi-surface)] rounded border border-[var(--color-orbi-border)] text-[9px] uppercase">
                      {item.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t border-[var(--color-orbi-border)]">
                <div className="text-[9px] font-bold uppercase text-[var(--color-orbi-danger)] tracking-wider">Dominant Risk Drivers</div>
                {selectedZone.topDrivers.length > 0 ? selectedZone.topDrivers.map((driver) => (
                  <div key={`${driver.code}-${driver.score}`} className="text-[10px] bg-[var(--color-orbi-surface)]/40 border border-[var(--color-orbi-border)]/50 p-1.5 rounded flex items-center justify-between">
                    <span className="text-[var(--color-orbi-text)] truncate pr-2">{driverLabel(driver.code)}</span>
                    <span className="font-mono text-[var(--color-orbi-text-muted)]">{driver.count}x</span>
                  </div>
                )) : (
                  <div className="flex items-center gap-2 text-emerald-400 text-[11px] font-mono leading-relaxed bg-emerald-500/5 p-2 rounded-lg border border-emerald-500/10">
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-500" />
                    <span>No elevated risk drivers for this node.</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-6 h-full text-[var(--color-orbi-text-muted)]">
              <Activity className="w-8 h-8 text-zinc-600 mb-2 animate-pulse" />
              <h4 className="text-xs font-bold text-[var(--color-orbi-text)] uppercase tracking-wider mb-1">Interactive Telemetry</h4>
              <p className="text-[10px] max-w-[240px] leading-relaxed">
                Hover over a heatmap cell or select a node to inspect real ORBI infrastructure risk density and driver evidence.
              </p>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--color-orbi-border)] flex items-center justify-between text-[9px] font-mono text-[var(--color-orbi-text-muted)]">
            <span>AUDIT: COMPLIANCE_NODE_RISK_DENSITY</span>
            <div className="flex items-center gap-1">
              <Zap className="w-2.5 h-2.5 text-[var(--color-orbi-accent)]" />
              <span>LIVE FEED SECURE</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[auto_1fr_auto] gap-x-8 gap-y-4 items-center mt-6 pt-5 border-t border-[var(--color-orbi-border)]">
        <div className="text-[10px] uppercase font-bold text-[var(--color-orbi-text-muted)] tracking-wider whitespace-nowrap hidden lg:block">Risk Levels:</div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 w-full">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded bg-red-500/20 border border-red-500/40 shadow-[inset_0_0_6px_rgba(239,68,68,0.2)] shrink-0" />
            <span className="text-[10px] font-mono text-[var(--color-orbi-text)] whitespace-nowrap">Critical (&gt;=75)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded bg-orange-500/20 border border-orange-500/35 shrink-0" />
            <span className="text-[10px] font-mono text-[var(--color-orbi-text)] whitespace-nowrap">Degraded (&gt;=60)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded bg-amber-500/20 border border-amber-500/35 shrink-0" />
            <span className="text-[10px] font-mono text-[var(--color-orbi-text)] whitespace-nowrap">Watch (&gt;=35)</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded bg-[var(--color-orbi-surface)] border border-zinc-900/40 shrink-0" />
            <span className="text-[10px] font-mono text-[var(--color-orbi-text)] whitespace-nowrap">Healthy (&lt;35)</span>
          </div>
        </div>

        <div className="flex items-center gap-4 justify-start lg:justify-end h-8">
          <button
            onClick={() => setShowTrendLine(!showTrendLine)}
            className="flex items-center gap-1.5 text-[10px] uppercase font-bold text-[var(--color-orbi-text-muted)] hover:text-[var(--color-orbi-text)] tracking-wider whitespace-nowrap transition-colors"
          >
            <Activity className={clsx('w-3 h-3', showTrendLine ? 'text-[var(--color-orbi-accent)]' : '')} />
            {showTrendLine ? 'Hide Trend' : 'Global Risk 24h'}
          </button>

          {showTrendLine && (
            <div className="h-8 min-h-8 w-32 min-w-32 border-l border-[var(--color-orbi-border)] pl-4">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData}>
                  <Line type="monotone" dataKey="risk" stroke="var(--color-orbi-accent)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="mt-4 flex items-center gap-2 text-[10px] text-[var(--color-orbi-text-muted)]">
          <ShieldAlert className="w-3.5 h-3.5 text-[var(--color-orbi-warning)]" />
          <span>{alerts.length} risk/audit alerts are loaded elsewhere in the dashboard. Node density comes from backend operational aggregation.</span>
        </div>
      )}
    </div>
  );
}
