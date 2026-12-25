import {
  mockHealth,
  mockTransactions,
  mockUsers,
  mockWallets,
  mockStaff,
  mockProviders,
  mockAuditLogs,
  mockDevices,
  mockSupportTickets,
  mockIdentityCases,
  chartData,
} from '../data';

export function getMockResponse(path: string, method: string, body?: any): any {
  const cleanPath = path.split('?')[0];

  // Health
  if (cleanPath === '/health' || cleanPath === '/ready' || cleanPath.endsWith('/health')) {
    return {
      success: true,
      service: 'orbi-portal-bff',
      status: 'healthy',
      data: mockHealth,
    };
  }

  // Transactions
  if (cleanPath.includes('/transactions/summary')) {
    return {
      success: true,
      data: {
        totalSettled: 489200,
        volume: 8940000,
        count: mockTransactions.length,
        successRate: 99.8,
      },
    };
  }

  if (cleanPath.includes('/transactions') && method === 'GET') {
    return {
      success: true,
      data: mockTransactions,
    };
  }

  if (cleanPath.includes('/transactions') && (method === 'POST' || method === 'PATCH')) {
    return {
      success: true,
      message: 'Transaction mutation processed and recorded to audit chain.',
      data: { id: `TXN-${Math.floor(Math.random() * 900000 + 100000)}`, status: 'settled' },
    };
  }

  // Users
  if (cleanPath.includes('/admin/users') || cleanPath.includes('/users')) {
    if (method === 'PATCH' || method === 'POST') {
      return { success: true, message: 'User updated successfully in sandbox.' };
    }
    return {
      success: true,
      data: mockUsers,
    };
  }

  // Wallets
  if (cleanPath.includes('/wallets')) {
    return {
      success: true,
      data: mockWallets,
    };
  }

  // Staff
  if (cleanPath.includes('/admin/staff')) {
    return {
      success: true,
      data: mockStaff,
    };
  }

  // Devices
  if (cleanPath.includes('/admin/devices')) {
    return {
      success: true,
      data: mockDevices,
    };
  }

  // Audit
  if (cleanPath.includes('/audit') || cleanPath.includes('/logs')) {
    return {
      success: true,
      data: mockAuditLogs,
    };
  }

  // Providers & Routing
  if (cleanPath.includes('/providers') || cleanPath.includes('/gateway/providers')) {
    return {
      success: true,
      data: mockProviders,
    };
  }

  // Gateway scheduler & health
  if (cleanPath.includes('/gateway/scheduler/health')) {
    return {
      success: true,
      data: {
        status: 'healthy',
        activeJobs: 14,
        queueLatencyMs: 12,
        throughput: '1,420 TPS',
      },
    };
  }

  // Support tickets
  if (cleanPath.includes('/support-tickets') || cleanPath.includes('/support')) {
    return {
      success: true,
      data: mockSupportTickets,
    };
  }

  // Identity verification cases
  if (cleanPath.includes('/identity/cases') || cleanPath.includes('/kyc')) {
    return {
      success: true,
      data: mockIdentityCases,
    };
  }

  // Risk & Compliance
  if (cleanPath.includes('/compliance/zones')) {
    return {
      success: true,
      data: [
        { id: 'ZONE-US-FED', name: 'US FedNow Clearing Tier-1', status: 'COMPLIANT', riskLevel: 'LOW' },
        { id: 'ZONE-EU-SEPA', name: 'SEPA RT1 Eurozone Tier-1', status: 'COMPLIANT', riskLevel: 'LOW' },
        { id: 'ZONE-UK-CHAPS', name: 'Bank of England RTGS Clearing', status: 'COMPLIANT', riskLevel: 'LOW' },
      ],
    };
  }

  if (cleanPath.includes('/risk') || cleanPath.includes('/compliance')) {
    return {
      success: true,
      data: {
        alerts: [],
        riskScore: 2.4,
        anomaliesDetected: 0,
        activeMonitors: 28,
        zones: [
          { zone: 'North America FedNow', density: '0.02%', status: 'nominal' },
          { zone: 'European Union SEPA', density: '0.04%', status: 'nominal' },
        ],
      },
    };
  }

  // Config & FX
  if (cleanPath.includes('/config/fx-rates') || cleanPath.includes('/fx/quote')) {
    return {
      success: true,
      data: {
        rates: { USD: 1.0, EUR: 0.92, GBP: 0.79, JPY: 154.2, CHF: 0.88, CAD: 1.36 },
        lastUpdated: new Date().toISOString(),
      },
    };
  }

  if (cleanPath.includes('/config/ledger')) {
    return {
      success: true,
      data: {
        systemStatus: 'OPEN',
        dailyLimit: 50000000,
        doubleEntryStrict: true,
        auditChainVersion: 'v28.0-PLATINUM',
      },
    };
  }

  if (cleanPath.includes('/admin/b2b/agent-float-dashboard')) {
    return {
      success: true,
      data: {
        totalAgents: 42,
        activeFloat: 1850000,
        pendingSettlements: 3,
      },
    };
  }

  if (cleanPath.includes('/admin/b2b/risk-dashboard')) {
    return {
      success: true,
      data: {
        highRiskActors: 0,
        mediumRiskActors: 2,
        clearedActors: 140,
      },
    };
  }

  // Dashboard fallback
  if (cleanPath.includes('/dashboard')) {
    return {
      success: true,
      data: {
        kpis: [
          { label: 'Settled Ledger Volume', value: 'USD 8,940,000.00', change: 'Primary Rail', trend: 'up' },
          { label: 'Active Institutional Wallets', value: '142', change: 'Online', trend: 'up' },
          { label: 'Tx Success Rate', value: '99.98%', change: 'Nominal', trend: 'up' },
          { label: 'Operational Hazards', value: '0', change: 'Zero Flags', trend: 'down' },
        ],
        chart: chartData,
      },
    };
  }

  // Generic fallback: return success with empty array or empty object
  return {
    success: true,
    data: cleanPath.endsWith('s') || cleanPath.endsWith('s/') ? [] : {},
    message: 'Institutional sandbox preview mode',
  };
}
