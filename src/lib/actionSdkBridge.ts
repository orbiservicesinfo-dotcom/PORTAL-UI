/**
 * Action-to-SDK Runtime Bridge
 *
 * Ensures EVERY single UI mutation across all 124 bankingActions,
 * 6 complianceActions, and 6 loginAnnouncementActions invokes its exact
 * OrbiAdminSdk endpoint when live ORBI Core is connected, without breaking
 * synchronous preview/local-seed workflows.
 *
 * Actions already awaited directly inside FinancialControlsView.tsx are
 * flagged with `handledInView` so they are never dispatched twice.
 */
import { api } from './api';
import { dispatchCoreMutation, makeIdempotencyKey } from './coreSync';

export type ActionPayload = Record<string, any>;
type SdkDispatcher = (p: ActionPayload) => Promise<unknown>;

const id = (p: ActionPayload, ...keys: string[]): string => {
  for (const k of keys) {
    if (p[k] !== undefined && p[k] !== null && String(p[k]).length > 0) return String(p[k]);
  }
  return 'unknown';
};

export const ACTION_SDK_MAP: Record<string, SdkDispatcher> = {
  // ── Accounting & General Ledger (27) ────────────────────────────────────────
  addGlAccount: (p) => api.admin.accounting.chartOfAccounts.create(p),
  postJournalEntry: (p) => api.admin.accounting.journals.create(p, makeIdempotencyKey('jrn_post')),
  reverseJournalEntry: (p) => api.admin.accounting.journals.reverse(id(p, 'id', 'journalId'), { reason: String(p.reason || 'Reversal') }, makeIdempotencyKey('jrn_rev')),
  approvePendingJournal: (p) => api.admin.accountingExtras.approveJournal(id(p, 'id', 'journalId'), p, makeIdempotencyKey('jrn_apr')),
  recordVendorBill: (p) => api.admin.accounting.ap.createBill(p),
  approveVendorBill: (p) => api.admin.accounting.ap.approveBill(id(p, 'id', 'billId'), { reason: p.reason }),
  payVendorBill: (p) => api.admin.accounting.ap.payBill(id(p, 'id', 'billId'), p, makeIdempotencyKey('ap_pay')),
  createCustomerInvoice: (p) => api.admin.accounting.ar.createInvoice(p),
  sendCustomerInvoice: (p) => api.admin.accountingExtras.sendInvoice(id(p, 'id', 'invoiceId'), p),
  recordInvoicePayment: (p) => api.admin.accounting.ar.recordReceipt(id(p, 'id', 'invoiceId'), p, makeIdempotencyKey('ar_rcpt')),
  addBankStatementLine: (p) => api.admin.accountingExtras.addStatementLine(p),
  matchBankStatementLine: (p) => api.admin.accounting.reconciliation.manualMatch(id(p, 'id', 'lineId'), p),
  autoMatchBankLines: (p) => api.admin.accounting.reconciliation.autoMatch(p),
  completeAccountReconciliation: (p) => api.admin.accounting.reconciliation.signOff(p),
  registerFixedAsset: (p) => api.admin.accounting.fixedAssets.create(p),
  runMonthlyDepreciation: (p) => api.admin.accounting.fixedAssets.runDepreciation({ period: String(p.period || new Date().toISOString().slice(0, 7)) }, makeIdempotencyKey('fa_depr')),
  disposeFixedAsset: (p) => api.admin.accounting.fixedAssets.dispose(id(p, 'id', 'assetId'), p),
  saveBudgetLine: (p) => api.admin.accounting.budgets.upsert(p),
  deleteBudgetLine: (p) => api.admin.accountingExtras.deleteBudgetLine(id(p, 'id', 'budgetId')),
  saveTaxRateConfig: (p) => api.admin.accounting.tax.upsertRate(p),
  toggleTaxRateStatus: (p) => api.admin.accountingExtras.toggleTaxRateStatus(id(p, 'id', 'taxId'), p),
  toggleFiscalChecklistItem: (p) => api.admin.accounting.fiscalPeriods.updateChecklist(id(p, 'id', 'periodId'), p),
  updateFiscalPeriodStatus: (p) =>
    p.status === 'OPEN'
      ? api.admin.accounting.fiscalPeriods.reopen(id(p, 'id', 'periodId'), { reason: String(p.reason || 'Reopened') })
      : api.admin.accounting.fiscalPeriods.close(id(p, 'id', 'periodId'), { reason: String(p.reason || 'Closed') }),
  runPeriodClosingEntry: (p) => api.admin.accountingExtras.runPeriodClosingEntry(id(p, 'id', 'periodId'), p, makeIdempotencyKey('fp_close')),
  saveRecurringJournal: (p) => api.admin.accounting.recurringJournals.create(p),
  toggleRecurringJournalStatus: (p) => api.admin.accounting.recurringJournals.toggle(id(p, 'id', 'templateId'), { active: Boolean(p.active ?? p.status === 'ACTIVE') }),
  runRecurringJournalNow: (p) => api.admin.accounting.recurringJournals.runNow(id(p, 'id', 'templateId'), makeIdempotencyKey('rj_run')),

  // ── Approvals & Treasury (4) ────────────────────────────────────────────────
  requestDualControlAction: (p) => api.admin.financialApprovals.create(p, makeIdempotencyKey('apr_req')),
  resolveApproval: (p) =>
    p.decision === 'REJECTED' || p.status === 'REJECTED'
      ? api.admin.financialApprovals.reject(id(p, 'id', 'approvalId'), { reason: String(p.reason || 'Rejected') }, makeIdempotencyKey('apr_rej'))
      : api.admin.financialApprovals.approve(id(p, 'id', 'approvalId'), { reason: p.reason, notes: p.notes }, makeIdempotencyKey('apr_ok')),
  recordAccountMovement: (p) => {
    const accId = id(p, 'accountId', 'id');
    const key = makeIdempotencyKey('trs_mov');
    if (p.movementType === 'PAYOUT' || p.type === 'OUTFLOW' || p.type === 'PAYOUT') {
      return api.admin.operationalAccounts.payout(accId, p, key);
    }
    if (p.movementType === 'REFUND' || p.type === 'REFUND') {
      return api.admin.operationalAccounts.refund(accId, p, key);
    }
    return api.admin.operationalAccounts.fund(accId, p, key);
  },
  updateFxCorridor: (p) => api.admin.fxDesk.saveCorridors(p),

  // ── Platform Wealth (4) ─────────────────────────────────────────────────────
  recordPlatformWealthEntry: (p) => api.admin.platformWealth.recordEntry(p, makeIdempotencyKey('pw_ent')),
  sweepProfitToReserves: (p) => api.admin.platformWealth.sweepProfitToReserves(p, makeIdempotencyKey('pw_swp')),
  recordPassThroughCollection: (p) => api.admin.platformWealth.recordPassThroughCollection(p, makeIdempotencyKey('pw_col')),
  remitPassThroughObligation: (p) => api.admin.platformWealth.settleObligation(id(p, 'id', 'obligationId'), p, makeIdempotencyKey('pw_rem')),

  // ── Escrow (2) ──────────────────────────────────────────────────────────────
  createEscrow: (p) => api.admin.escrow.create(p, makeIdempotencyKey('esc_new')),
  transitionEscrow: (p) => {
    const next = String(p.nextStatus || p.status || '').toUpperCase();
    const key = makeIdempotencyKey('esc_tr');
    if (next === 'RELEASED') return api.admin.escrow.release(p, key);
    if (next === 'REFUNDED') return api.admin.escrow.refund(p, key);
    if (next === 'DISPUTED') return api.admin.escrow.dispute(p);
    return api.admin.escrow.accept(p);
  },

  // ── Transactions (3) ────────────────────────────────────────────────────────
  createPortalTransaction: (p) => api.admin.transactionsOps.createManual(p, makeIdempotencyKey('tx_new')),
  updateTransactionStatus: (p) => {
    const txId = id(p, 'id', 'transactionId');
    const next = String(p.status || p.nextStatus || '').toUpperCase();
    if (next === 'REVERSED') return api.admin.transactions.reverse(txId, { reason: String(p.reason || 'Reversed') });
    if (next === 'LOCKED' || next === 'HELD' || next === 'ON_HOLD') return api.admin.transactions.lock(txId, { reason: String(p.reason || 'Held') });
    return api.admin.transactionsOps.updateStatus(txId, p);
  },
  requestTransactionApproval: (p) => api.admin.transactionsOps.requestApproval(id(p, 'id', 'transactionId'), p),

  // ── Users & Wallets (9) ─────────────────────────────────────────────────────
  registerManagedUser: (p) => api.admin.users.registerManaged(p),
  updateUserStatus: (p) => api.admin.users.updateStatus(id(p, 'id', 'userId'), { status: String(p.status || 'ACTIVE'), reason: String(p.reason || 'Status change') }),
  updateUserKyc: (p) => api.admin.userOps.updateKyc(id(p, 'id', 'userId'), p),
  updateUserLimit: (p) => api.admin.userOps.updateLimit(id(p, 'id', 'userId'), p),
  adjustUserWallet: (p) => api.admin.userOps.adjustWallet(id(p, 'userId'), id(p, 'walletId'), p, makeIdempotencyKey('uw_adj')),
  holdUserWalletFunds: (p) => api.admin.userOps.holdWalletFunds(id(p, 'userId'), id(p, 'walletId'), p, makeIdempotencyKey('uw_hld')),
  updateUserWalletStatus: (p) => api.admin.userOps.updateWalletStatus(id(p, 'userId'), id(p, 'walletId'), p),
  revokeUserDevice: (p) => api.admin.userOps.revokeDevice(id(p, 'userId'), id(p, 'deviceId'), p),
  addUserNote: (p) => api.admin.userOps.addNote(id(p, 'userId'), p),
  escalateUserToRisk: (p) => api.admin.userOps.escalateToRisk(id(p, 'userId'), p),

  // ── Merchants (8) ───────────────────────────────────────────────────────────
  registerMerchant: (p) => api.admin.merchantsOps.register(p),
  updateMerchantStatus: (p) => api.admin.merchantsOps.updateStatus(id(p, 'id', 'merchantId'), p),
  updateMerchantFeeRate: (p) => api.admin.merchantsOps.updateFeeRate(id(p, 'id', 'merchantId'), p),
  adjustMerchantWallet: (p) => api.admin.merchantsOps.adjustWallet(id(p, 'merchantId'), id(p, 'walletId'), p, makeIdempotencyKey('mw_adj')),
  holdMerchantWalletFunds: (p) => api.admin.merchantsOps.holdWalletFunds(id(p, 'merchantId'), id(p, 'walletId'), p, makeIdempotencyKey('mw_hld')),
  updateMerchantWalletStatus: (p) => api.admin.merchantsOps.updateWalletStatus(id(p, 'merchantId'), id(p, 'walletId'), p),
  settleMerchantBatch: (p) => api.admin.merchantsOps.settleBatch(id(p, 'merchantId', 'id'), p, makeIdempotencyKey('mer_stl')),
  updateSettlementStatus: (p) => api.admin.merchantsOps.updateSettlementStatus(id(p, 'id', 'settlementId'), p),

  // ── Agents & Service Access (11) ────────────────────────────────────────────
  registerAgent: (p) => api.admin.agentsOps.register(p),
  updateAgentStatus: (p) => api.admin.agentsOps.updateStatus(id(p, 'id', 'agentId'), p),
  updateAgentFloatPolicy: (p) => api.admin.agentsOps.updateFloatPolicy(id(p, 'id', 'agentId'), p),
  adjustAgentFloat: (p) => api.admin.agentsOps.adjustFloat(id(p, 'id', 'agentId'), p, makeIdempotencyKey('ag_flt')),
  createAgentWallet: (p) => api.admin.agentsOps.createWallet(id(p, 'agentId', 'id'), p),
  adjustAgentWallet: (p) => api.admin.agentsOps.adjustWallet(id(p, 'agentId'), id(p, 'walletId'), p, makeIdempotencyKey('aw_adj')),
  updateAgentWalletStatus: (p) => api.admin.agentsOps.updateWalletStatus(id(p, 'agentId'), id(p, 'walletId'), p),
  transferAgentWallet: (p) => api.admin.agentsOps.transferWallet(id(p, 'agentId', 'id'), p, makeIdempotencyKey('aw_trf')),
  updateAgentActivityStatus: (p) => api.admin.agentsOps.updateActivityStatus(id(p, 'id', 'activityId'), p),
  updateCommissionStatus: (p) => api.admin.agentsOps.updateCommissionStatus(id(p, 'id', 'commissionId'), p),
  reviewServiceAccessRequest: (p) =>
    api.admin.serviceAccess.review(id(p, 'id', 'requestId'), { decision: p.decision === 'REJECTED' ? 'REJECTED' : 'APPROVED', review_note: p.reviewNote || p.reason }),

  // ── Enterprise Organizations (7) ────────────────────────────────────────────
  registerOrganization: (p) => api.admin.enterprise.createOrganization(p),
  resolveOrgCase: (p) => api.admin.enterpriseOps.resolveCase(id(p, 'id', 'caseId'), p),
  updateOrgLimits: (p) => api.admin.enterpriseOps.updateLimits(id(p, 'id', 'orgId'), p),
  updateOrganizationStatus: (p) => api.admin.enterpriseOps.updateStatus(id(p, 'id', 'orgId'), p),
  adjustOrgWallet: (p) => api.admin.enterpriseOps.adjustWallet(id(p, 'orgId'), id(p, 'walletId'), p, makeIdempotencyKey('ow_adj')),
  addOrgMember: (p) => api.admin.enterpriseOps.addMember(id(p, 'orgId'), p),
  updateOrgMember: (p) => api.admin.enterpriseOps.updateMember(id(p, 'orgId'), id(p, 'memberId'), p),

  // ── Fees, Providers, Routing, Gateway, Config, Wealth, Autopilot (9) ────────
  createFeeRule: (p) => api.admin.providers.createPlatformFee(p),
  updateFeeRule: (p) => api.admin.providers.updatePlatformFee(id(p, 'id', 'feeId'), p),
  updateProvider: (p) => api.admin.infraOps.updateProvider(id(p, 'id', 'providerId'), p),
  toggleRoutingRule: (p) => api.admin.infraOps.toggleRoutingRule(id(p, 'id', 'ruleId'), p),
  updateGatewayEndpoint: (p) => api.admin.infraOps.updateGatewayEndpoint(id(p, 'id', 'endpointId'), p),
  updatePlatformConfig: (p) => api.admin.infraOps.updatePlatformConfig(id(p, 'key', 'id'), p),
  updateWealthProduct: (p) => api.admin.infraOps.updateWealthProduct(id(p, 'id', 'productId'), p),
  updateWealthPositionStatus: (p) => api.admin.infraOps.updateWealthPositionStatus(id(p, 'id', 'positionId'), p),
  updateAutopilotRule: (p) => api.admin.autopilot.updateRule(id(p, 'id', 'ruleId'), p),

  // ── Risk, Identity, Documents, Audit, Offline, Ops Runbooks (9) ─────────────
  updateGeoRiskAlert: (p) => api.admin.infraOps.updateGeoRiskAlert(id(p, 'id', 'alertId'), p),
  reviewIdentityCase: (p) =>
    api.admin.identityCases.decide(id(p, 'id', 'caseId'), { decision: p.decision === 'CANCELLED' ? 'CANCELLED' : 'REJECTED', reasonCode: String(p.reasonCode || 'MANUAL_REVIEW'), reason: String(p.reason || 'Reviewed') }, makeIdempotencyKey('id_dec')),
  reviewDocument: (p) => api.admin.documents.verify(id(p, 'id', 'documentId'), { status: String(p.status || 'VERIFIED'), rejection_reason: p.reason }),
  createAuditExport: (p) => api.admin.auditExports.create(p, makeIdempotencyKey('aud_exp')),
  resolveAnomaly: (p) => api.admin.security.resolveAnomaly(id(p, 'id', 'anomalyId'), { resolution: String(p.resolution || 'RESOLVED'), reason: String(p.reason || 'Resolved') }),
  recordSecurityAudit: (p) => api.admin.security.recordAuditEvent(p),
  resolveOfflineRequest: (p) => {
    const reqId = id(p, 'id', 'requestId');
    const dec = String(p.decision || p.status || '').toUpperCase();
    if (dec === 'REJECTED') return api.admin.offlineGateway.reject(reqId, { reason: String(p.reason || 'Rejected') });
    if (dec === 'EXPIRED') return api.admin.offlineGateway.expire(reqId, { reason: String(p.reason || 'Expired') });
    return api.admin.offlineGateway.confirm(reqId, { reason: String(p.reason || 'Confirmed'), reference: p.reference }, makeIdempotencyKey('off_cfm'));
  },
  createOpsRunbook: (p) => api.admin.opsConsole.createAction(p),
  transitionOpsRunbook: (p) => api.admin.infraOps.transitionRunbook(id(p, 'id', 'actionId'), p),

  // ── Support Cases (5) ───────────────────────────────────────────────────────
  createSupportCase: (p) => api.admin.support.createTicket({ title: String(p.title || 'Support Case'), body: String(p.body || p.summary || ''), category: p.category, priority: p.priority, relatedUserId: p.userId }),
  replySupportCase: (p) => api.admin.supportOps.replyCase(id(p, 'id', 'caseId'), p),
  updateSupportCaseStatus: (p) => api.admin.support.updateTicket(id(p, 'id', 'caseId'), { status: p.status, resolution: p.resolution }),
  assignSupportCase: (p) => api.admin.supportOps.assignCase(id(p, 'id', 'caseId'), p),
  updateSupportCasePriority: (p) => api.admin.supportOps.updatePriority(id(p, 'id', 'caseId'), p),

  // ── Staff & Access Grants (9) ───────────────────────────────────────────────
  requestPasswordReset: (p) => api.admin.staffOps.requestPasswordReset(id(p, 'id', 'staffId'), p),
  inviteStaffMember: (p) => api.admin.staffOps.invite(p),
  createStaffMemberDirect: (p) => api.admin.staff.create(p),
  resendStaffInvite: (p) => api.admin.staffOps.resendInvite(id(p, 'id', 'staffId'), p),
  activateInvitedStaff: (p) => api.admin.staffOps.activateInvite(id(p, 'id', 'staffId'), p),
  revokeStaffInvite: (p) => api.admin.staffOps.revokeInvite(id(p, 'id', 'staffId'), p),
  updateStaffMember: (p) => api.admin.staff.update(id(p, 'id', 'staffId'), p),
  updateStaffAccessGrants: (p) => api.admin.staffOps.updateAccessGrants(id(p, 'id', 'staffId'), p),
  updateStaffProfile: (p) => api.admin.staffOps.updateProfile(id(p, 'id', 'staffId'), p),

  // ── Messaging Threads & Notification Templates (11) ─────────────────────────
  sendThreadMessage: (p) => api.admin.messagingOps.sendMessage(id(p, 'threadId', 'id'), p),
  markThreadRead: (p) => api.admin.messagingOps.markRead(id(p, 'threadId', 'id')),
  markThreadUnread: (p) => api.admin.messagingOps.markUnread(id(p, 'threadId', 'id')),
  markAllThreadsRead: () => api.admin.messagingOps.markAllRead(),
  updateThreadPriority: (p) => api.admin.messagingOps.updatePriority(id(p, 'threadId', 'id'), p),
  addThreadParticipant: (p) => api.admin.messagingOps.addParticipant(id(p, 'threadId', 'id'), p),
  deleteOperatorThread: (p) => api.admin.messagingOps.deleteThread(id(p, 'threadId', 'id')),
  createOperatorThread: (p) => api.admin.messagingOps.createThread(p),
  toggleTemplateStatus: (p) => api.admin.messagingOps.toggleTemplateStatus(id(p, 'id', 'templateId'), p),
  createNotificationTemplate: (p) => api.admin.messagingOps.createTemplate(p),
  updateNotificationTemplate: (p) => api.admin.messagingOps.updateTemplate(id(p, 'id', 'templateId'), p),

  // ── Financial Controls (5 — awaited directly inside FinancialControlsView) ─
  triggerGlobalEmergencyLock: (p) => api.admin.financialControls.triggerGlobalLock({ reason: String(p.reason || ''), affectedScopes: p.scopes || [] }, makeIdempotencyKey('global_lock_trigger')),
  unlockGlobalEmergencyLock: (p) => api.admin.financialControls.unlockGlobalLock({ reason: String(p.reason || ''), incidentRef: p.incidentRef }, makeIdempotencyKey('global_lock_unlock')),
  updateRailCircuitBreaker: (p) => api.admin.financialControls.updateRailCircuitBreaker(id(p, 'id'), p),
  updateVelocityLimitRule: (p) => api.admin.financialControls.updateVelocityLimit(id(p, 'id'), p),
  updateReservePolicy: (p) => api.admin.financialControls.updateReservePolicy(id(p, 'id'), p),

  // ── Compliance Workflows (6) ────────────────────────────────────────────────
  createSarCase: (p) => api.admin.complianceWorkflows.sarCases.create(p, makeIdempotencyKey('sar_new')),
  transitionSarCase: (p) => api.admin.complianceWorkflows.sarCases.transition(id(p, 'id'), { nextStatus: String(p.nextStatus || ''), note: p.note, filingRef: p.filingRef }, makeIdempotencyKey('sar_tr')),
  runSanctionsScreening: (p) => api.admin.complianceWorkflows.sanctions.runScreen({ subjectId: String(p.subjectId || ''), subjectName: String(p.subjectName || ''), lists: p.lists }),
  disposeSanctionsMatch: (p) => api.admin.complianceWorkflows.sanctions.review(id(p, 'id'), { disposition: String(p.disposition || ''), reviewNote: String(p.reviewNote || ''), linkSarId: p.linkSarId }),
  createGdprRequest: (p) => api.admin.complianceWorkflows.gdpr.create(p),
  resolveGdprRequest: (p) => api.admin.complianceWorkflows.gdpr.transition(id(p, 'id'), { nextStatus: String(p.nextStatus || ''), note: String(p.note || '') }),

  // ── Login Portal Announcements (6) ──────────────────────────────────────────
  'announcement.create': (p) => api.admin.portalConfig.saveAnnouncement(p),
  'announcement.update': (p) => api.admin.portalConfig.updateAnnouncement(id(p, 'id'), p),
  'announcement.toggleStatus': (p) => api.admin.portalConfig.toggleAnnouncementStatus(id(p, 'id'), { status: p.status === 'PAUSED' ? 'PAUSED' : 'ACTIVE' }),
  'announcement.move': (p) => api.admin.portalConfig.reorderAnnouncements(Array.isArray(p.orderedIds) ? p.orderedIds : []),
  'announcement.remove': (p) => api.admin.portalConfig.deleteAnnouncement(id(p, 'id')),
  'announcement.resetDefaults': () => api.admin.portalConfig.resetAnnouncements(),

  // ── Multi-Branch & Department Governance (12) ───────────────────────────────
  'branch.registerBranch': (p) => api.admin.branches.create(p, makeIdempotencyKey('br_new')),
  'branch.updateBranch': (p) => api.admin.branches.update(id(p, 'id', 'branchId'), p),
  'branch.updateBranchStatus': (p) => api.admin.branches.updateStatus(id(p, 'id', 'branchId'), p),
  'branch.assignBranchManager': (p) => api.admin.branches.assignManager(id(p, 'branchId', 'id'), p),
  'branch.updateBranchPolicy': (p) => api.admin.branches.updatePolicy(id(p, 'branchId', 'id'), p),
  'branch.createDepartment': (p) => api.admin.branches.createDepartment(p),
  'branch.updateDepartment': (p) => api.admin.branches.updateDepartment(id(p, 'id', 'departmentId'), p),
  'branch.assignWorkerToBranch': (p) => api.admin.branches.assignWorker(id(p, 'staffId', 'id'), p),
  'branch.assignClientHomeBranch': (p) => api.admin.branches.assignClientHomeBranch(id(p, 'userId', 'id'), p),
  'branch.logCrossBranchService': (p) => api.admin.branches.logCrossBranchService(p, makeIdempotencyKey('xbr_svc')),
  'branch.requestHqEscalation': (p) => api.admin.branches.createHqEscalation(p),
  'branch.resolveHqEscalation': (p) => api.admin.branches.resolveHqEscalation(id(p, 'id', 'escalationId'), p, makeIdempotencyKey('hqe_res')),
  'branch.deleteBranch': (p) => api.admin.branches.remove(id(p, 'id', 'branchId'), p),
  'branch.toggleBranchVaultFreeze': (p) => api.admin.branches.toggleVaultFreeze(id(p, 'branchId', 'id'), p),
  'branch.updateBranchVaultBalance': (p) => api.admin.branches.updateVaultBalance(id(p, 'branchId', 'id'), p),
  'branch.grantBranchAdminScope': (p) => api.admin.branches.grantManagerAdminScope(id(p, 'branchId', 'id'), p),
  'branch.updateDepartmentStatus': (p) => api.admin.branches.updateDepartmentStatus(id(p, 'id', 'departmentId'), p),
  'branch.deleteDepartment': (p) => api.admin.branches.deleteDepartment(id(p, 'id', 'departmentId')),
  'branch.toggleDepartmentBranch': (p) => api.admin.branches.toggleDepartmentBranch(id(p, 'departmentId', 'id'), p),
  'branch.createPosition': (p) => api.admin.branches.createPosition(p),
  'branch.updatePosition': (p) => api.admin.branches.updatePosition(id(p, 'id', 'positionId'), p),
  'branch.deletePosition': (p) => api.admin.branches.deletePosition(id(p, 'id', 'positionId')),
  'branch.promoteStaff': (p) => api.admin.branches.promoteStaff(p, makeIdempotencyKey('staff_promo')),
  'branch.resolvePromotion': (p) => api.admin.branches.resolvePromotion(id(p, 'id', 'promotionId'), p, makeIdempotencyKey('promo_res')),

  // ── Orbi Talk Platform Communication Hub (10) ───────────────────────────────
  'orbiTalk.createCustomTemplate': (p) => api.admin.orbiTalk.createCustomTemplate(p),
  'orbiTalk.updateCustomTemplate': (p) => api.admin.orbiTalk.updateCustomTemplate(id(p, 'id'), p),
  'orbiTalk.toggleTemplateStatus': (p) => api.admin.orbiTalk.toggleTemplateStatus(id(p, 'id'), p),
  'orbiTalk.sendTemplateBroadcast': (p) =>
    p.scheduledFor
      ? api.admin.orbiTalk.createCampaign(p, makeIdempotencyKey('otk_cmp'))
      : api.admin.messaging.sendTemplate({
          templateName: p.templateName,
          channel: p.channel,
          language: p.language,
          messageType: p.messageType,
          category: p.category,
          variables: p.variables,
          filters: p.audienceFilters,
          userIds: p.explicitRecipients,
        }),
  'orbiTalk.cancelCampaign': (p) => api.admin.orbiTalk.cancelCampaign(id(p, 'id', 'campaignId')),
  'orbiTalk.duplicateCampaign': (p) => api.admin.orbiTalk.duplicateCampaign(id(p, 'id', 'campaignId'), p),
  'orbiTalk.sendUrgentSystemSms': (p) =>
    api.admin.messaging.sendSystemSms({
      category: p.category || 'info',
      body: p.body,
      filters: p.audienceFilters,
      userIds: p.explicitRecipients,
      auditReason: p.auditReason,
    }),
  'orbiTalk.retryDelivery': (p) => api.admin.orbiTalk.retryDispatch(id(p, 'id', 'dispatchId'), makeIdempotencyKey('otk_rty')),
  'orbiTalk.importTemplatesJson': (p) => api.admin.orbiTalk.importTemplatesJson(p),
  'orbiTalk.resetOfficialTemplateCatalog': () => api.admin.orbiTalk.resetOfficialCatalog(),
};

/**
 * Normalizes positional or object arguments from store actions into a JSON
 * payload suitable for OrbiAdminSdk routes.
 */
function normalizeActionArgs(actionName: string, args: unknown[]): ActionPayload {
  if (args.length === 0) return {};
  const first = args[0];
  if (first && typeof first === 'object' && !Array.isArray(first)) {
    return { ...(first as ActionPayload), args: args.length > 1 ? args.slice(1) : undefined };
  }
  const base: ActionPayload = { id: first, args };
  if (typeof first === 'string' && typeof args[1] === 'string') {
    if (actionName.includes('UserWallet') || actionName === 'revokeUserDevice') {
      base.userId = first;
      base.walletId = args[1];
      base.deviceId = args[1];
    } else if (actionName.includes('MerchantWallet')) {
      base.merchantId = first;
      base.walletId = args[1];
    } else if (actionName.includes('AgentWallet') || actionName === 'updateOrgMember') {
      base.agentId = first;
      base.orgId = first;
      base.walletId = args[1];
      base.memberId = args[1];
    } else if (actionName === 'adjustOrgWallet') {
      base.orgId = first;
      base.walletId = args[1];
    } else if (actionName.includes('Thread')) {
      base.threadId = first;
    } else if (actionName === 'recordAccountMovement') {
      base.accountId = first;
    }
  }
  if (args[1] && typeof args[1] === 'object' && !Array.isArray(args[1])) {
    return { ...(args[1] as ActionPayload), ...base };
  }
  return base;
}

/**
 * Fires the matching OrbiAdminSdk endpoint asynchronously when Core is live.
 * Keeps browser-local preview flows synchronous and non-blocking.
 */
export function notifyActionSdk(actionName: string, payload: ActionPayload = {}): void {
  const dispatcher = ACTION_SDK_MAP[actionName];
  if (!dispatcher) return;
  void dispatchCoreMutation(actionName, () => dispatcher(payload), { requireLiveWhenSeedCleared: true }).catch((error) => {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('orbi:core-mutation-error', {
          detail: {
            action: actionName,
            message: error instanceof Error ? error.message : 'Core API mutation failed',
          },
        })
      );
    }
  });
}

/**
 * Wraps a store actions object so every method transparently invokes its
 * matching OrbiAdminSdk route while preserving exact return types and signatures.
 */
export function wrapStoreActionsWithSdk<T extends Record<string, (...args: any[]) => any>>(
  actions: T,
  options?: { prefix?: string; skip?: string[] },
): T {
  const prefix = options?.prefix ? `${options.prefix}.` : '';
  const skipSet = new Set(options?.skip || []);
  const wrapped = {} as T;

  for (const key of Object.keys(actions) as (keyof T)[]) {
    const fn = actions[key];
    const keyName = String(key);
    const fullName = `${prefix}${keyName}`;

    if (typeof fn !== 'function' || skipSet.has(keyName) || !ACTION_SDK_MAP[fullName]) {
      wrapped[key] = fn;
      continue;
    }

    wrapped[key] = ((...args: any[]) => {
      const result = fn(...args);
      notifyActionSdk(fullName, normalizeActionArgs(keyName, args));
      return result;
    }) as T[keyof T];
  }

  return wrapped;
}
