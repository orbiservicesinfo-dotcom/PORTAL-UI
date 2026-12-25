export type Role = 
  | 'SUPER_ADMIN' 
  | 'ADMIN' 
  | 'IT' 
  | 'AUDIT' 
  | 'ACCOUNTANT' 
  | 'CUSTOMER_CARE' 
  | 'HUMAN_RESOURCE' 
  | 'FRAUD' 
  | 'RISK_OFFICER' 
  | 'MARKETING';

export type Permission = 
  | 'auth.login' | 'auth.logout' | 'auth.refresh' | 'auth.pwd_reset'
  | 'user.read' | 'user.update' | 'user.freeze'
  | 'wallet.read' | 'wallet.create' | 'wallet.update' | 'wallet.delete' | 'wallet.credit' | 'wallet.debit' | 'wallet.freeze'
  | 'transaction.create' | 'transaction.view' | 'transaction.verify' | 'transaction.reverse' | 'transaction.delete'
  | 'ledger.read' | 'ledger.write'
  | 'admin.approve' | 'admin.freeze' | 'admin.audit.read' | 'admin.user.manage'
  | 'staff.read' | 'staff.write'
  | 'provider.read' | 'provider.write'
  | 'institutional_account.read' | 'institutional_account.write'
  | 'provider_routing.read' | 'provider_routing.write'
  | 'config.ledger.read' | 'config.ledger.write' | 'config.fx.read' | 'config.fx.write' | 'config.commissions.read' | 'config.commissions.write'
  | 'reconciliation.read' | 'reconciliation.run'
  | 'device.read' | 'device.trust.manage'
  | 'kyc.review' | 'document.review' | 'service_access.review'
  | 'system.wallet.credit' | 'system.wallet.debit'
  | 'merchant.read' | 'merchant.create' | 'merchant.update' | 'merchant.settlement'
  | 'agent.cash.deposit' | 'agent.cash.withdraw' | 'agent.float.manage'
  | 'goal.read' | 'goal.create' | 'goal.update' | 'goal.delete'
  | 'category.read' | 'category.create' | 'category.update' | 'category.delete'
  | 'task.read' | 'task.create' | 'task.update' | 'task.delete';

export interface Session {
  token: string;
  user: {
    id: string;
    email: string;
    name: string;
    status: 'ACTIVE' | 'PENDING' | 'BLOCKED' | 'FROZEN';
  };
  role: Role;
  permissions: Permission[];
}

export type ViewState = 
  | 'dashboard' 
  | 'staff'
  | 'service-actors'
  | 'gateway'
  | 'wealth'
  | 'support'
  | 'messaging'
  | 'autopilot'
  | 'users' 
  | 'transactions' 
  | 'wallets' 
  | 'providers' 
  | 'fees' 
  | 'risk' 
  | 'identity-cases'
  | 'feature-operations'
  | 'devops' 
  | 'logs'
  | 'config-studio';

// Core Financial Models
export interface User {
  id: string;
  name: string;
  email: string;
  status: 'active' | 'suspended' | 'pending';
  statusReason?: string;
  statusReasonCode?: string;
  statusChangedAt?: string;
  statusChangedBy?: string;
  joinedAt: string;
  lastLogin: string;
}

export interface Transaction {
  id: string;
  sourceWalletId: string;
  targetWalletId: string;
  type: 'deposit' | 'withdrawal' | 'transfer' | 'fee' | 'fx';
  amount: number;
  currency: string;
  status: 'pending' | 'verified' | 'failed' | 'reversed' | 'settled';
  timestamp: string;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  eventType: 'auth' | 'security' | 'governance' | 'money_movement' | 'wallet' | 'provider' | 'fee' | 'messaging' | 'infrastructure';
  action: string;
  actorId: string;
  actorRole: string;
  targetId?: string;
  status: 'SUCCESS' | 'FAILED' | 'BLOCKED';
  riskSensitivity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  traceId?: string;
}

export interface Provider {
  providerCode: string;
  name: string;
  type: 'mobile_money' | 'bank' | 'card_gateway' | 'crypto' | 'wallet';
  status: 'ACTIVE' | 'INACTIVE' | 'DEGRADED';
  logicType: 'GENERIC_REST' | 'SOAP' | 'CUSTOM';
  apiBaseUrl: string;
  supportedCurrencies: string[];
}

export interface SystemHealth {
  status: 'healthy' | 'degraded' | 'down';
  uptime: number;
  activeNodes: number;
  lastDeployed: string;
  version: string;
  activeCloud: 'Primary' | 'Secondary';
}
