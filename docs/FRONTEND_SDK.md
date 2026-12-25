# ORBI Node Control — Frontend SDK Documentation (`docs/FRONTEND_SDK.md`)

Authoritative backend integration contract between the **ORBI Node Control Admin UI**, the same-origin portal BFF (`server/portal-bff.ts`), and the dedicated **`Orbi Core`** backend (`Orbi Core/`).

| Artifact | Path | Coverage |
| :--- | :--- | :--- |
| **SDK Client** | `src/lib/orbi-admin-sdk.ts` (singleton `src/lib/api.ts`) | **526 annotated methods** (298 `LIVE_CORE`, 228 `PROPOSED_CORE`) |
| **Action-to-SDK Runtime Bridge** | `src/lib/actionSdkBridge.ts` | **170 / 170 core store actions** auto-wired (`124` banking + `6` compliance + `6` announcements + `24` branch + `10` orbiTalk) + 11 proposed `staging.*` Branch Handoffs actions |
| **Machine-Readable Registry** | `src/lib/sdkEndpoints.ts` | **252 entries** across **all 38 `ViewState`s** + `auth` + `global` (59 `LIVE_CORE`, 193 `PROPOSED_CORE`) |
| **Live Sync Dispatcher** | `src/lib/coreSync.ts` | Idempotency keys, live/standby gating, strict error propagation when seed cleared |
| **Local Browser Seed Manager** | `src/lib/localSeedManager.ts` + `scripts/clear-seed.mjs` | 5 managed seed `localStorage` keys + one-command clear/restore (`orbi_staging_protocol_v1` preserved independently) |

> **Totals:** 170 mapped mutating actions · 65 Step-Up MFA protected controls · 42 idempotent endpoints · 100% inline JSDoc comments in `src/lib/orbi-admin-sdk.ts`.

---

## 1. Architecture & Security Contract

```text
Browser Admin UI  ──►  Store Actions (wrapped via actionSdkBridge.ts)
                  ──►  src/lib/api.ts (OrbiAdminSdk)
                  ──►  server/portal-bff.ts (Same-Origin, HttpOnly Cookie)
                  ──►  Orbi Core (Verified Server-Side RBAC, Branch Scope & Audit Trail)
```

1. **Zero Browser-Stored Tokens:** Staff OIDC bearer tokens remain server-side inside `server/portal-bff.ts`. Browser requests use `credentials: 'same-origin'` with an `HttpOnly`, `Secure`, `SameSite` session cookie.
2. **Multi-Branch, Branch Admin & Position Promotion Rules:** Every branch **must** record `country`, `countryCode`, `region`, and `name` (Branch Name). Platform `ADMIN` and `SUPER_ADMIN` have full branch administration controls (register, edit, vault freeze/balance, policy limits, suspend/reactivate, archive, department linking). An appointed **Branch Manager** automatically receives `BRANCH_ADMIN` scope (`ADMIN`-equivalent role inside their assigned branch). **Positions** carry a pre-configured `roleBundle: Role[]`, approval limit, and `isBranchAdmin` flag; promoting a staff member merges all permissions/views from the target position's role group (`buildAccessGrantsFromRoleGroup`). Promotions into `HQ_GLOBAL`, `SUPER_ADMIN`, or `requiresHqApproval` positions route to the HQ Super Admin queue when initiated by non-Super-Admin operators. Workers and client accounts retain home-branch attribution while cross-branch/cross-border servicing logs both `homeBranchId` and `servicingBranchId`.
3. **Standard Headers:** `Content-Type`, `x-orbi-app-id`, `x-orbi-app-origin`, `x-orbi-trace`, `x-orbi-device-id`, `x-orbi-user-role` (advisory only), `Idempotency-Key`, `x-orbi-step-up-token`, `x-csrf-token`, `x-orbi-monitor-key` (BFF-only).

---

## 2. Local Browser Seed Data & One-Command Clear

| Store ID | `localStorage` Key | Contents |
| :--- | :--- | :--- |
| `banking-control` | `orbi_banking_control_store_v2` | GL, AP/AR, recon, treasury, users, transactions, merchants, agents, FX, escrow, Emergency Lock, circuit breakers |
| `compliance` | `orbi_portal_compliance_workflows_v1` | SAR/STR cases, sanctions screening snapshots, GDPR requests |
| `login-announcements` | `orbi_login_announcements_v1` | Login portal announcement cards |
| `branches-departments` | `orbi_branch_departments_store_v1` | Branches (Country/Region/Name), departments, position templates (role groups), staff promotions, worker/client assignments, cross-branch services, HQ escalations |
| `orbi-talk` | `orbi_talk_store_v1` | 100 official Orbi Talk Gateway templates (`en`/`sw`, `sms`/`email`/`push`/`whatsapp`), promo campaigns, scheduled broadcasts, and delivery logs |
| `staging-protocol` *(preserved)* | `orbi_staging_protocol_v1` | **Branch Handoffs & Escalations** records (routine submissions & urgent escalations), SLA targets (`24h`/`8h`/`2h`), `isEscalated` flag, inline attachments, and audit timeline (`PRIORITY_ACCELERATED`) |

- **One-click UI:** **Infrastructure → System Health → Local Browser Seed Data → Clear All Seed Data**
- **Console command:** `window.ORBI_CLEAR_SEED_DATA()` (restore: `window.ORBI_RESTORE_SEED_DATA()`, inspect: `window.ORBI_SEED_STATUS()`)
- **CLI helper:** `npm run clear-seed`

---

## 3. Complete Route & Control Matrix (252 Entries · 40 Views Incl. `auth`, `global`, `orbi-talk` & `staging-protocol`)

Covered views: `accounting`, `agents`, `analytics`, `approvals`, `audit-exports`, `auth`, `autopilot`, `branches`, `config-studio`, `dashboard`, `devops`, `documents`, `enterprise`, `escrow`, `feature-operations`, `fees`, `financial-controls`, `fx-desk`, `gateway`, `global`, `identity-cases`, `logs`, `merchants`, `messaging`, `offline-gateway`, `ops-runbooks`, `orbi-talk`, `platform-wealth`, `providers`, `reconciliation`, `risk`, `service-actors`, `staff`, `staging-protocol` (*Branch Handoffs*), `support`, `transactions`, `treasury`, `users`, `wallets`, `wealth`.

### 1. Health & Platform Probes (devops)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `hlth-1` | `devops` | Primary Core Health | `api.health.primary()` | `GET /health` | `LIVE_CORE` | Public / BFF · src: `src/routes/public/index.ts` | Liveness probe for BFF/Core process. |
| `hlth-2` | `devops` | Readiness Probe | `api.health.ready()` | `GET /ready` | `LIVE_CORE` | Public / BFF · src: `src/routes/public/index.ts` | Readiness check (Redis, DB, Keycloak, Core). |
| `hlth-3` | `devops` | Deep Diagnostics | `api.health.deep()` | `GET /health/deep` | `LIVE_CORE` | Public / BFF · src: `src/routes/public/index.ts` | Subsystem diagnostics across Core dependencies. |
| `hlth-4` | `devops` | Gateway Edge Health | `api.health.gateway()` | `GET /health (gateway)` | `LIVE_CORE` | Public / BFF · src: `src/routes/public/index.ts` | Payment gateway edge health probe. |
| `sys-1` | `devops` | System Bootstrap | `api.admin.system.bootstrap()` | `GET /v1/sys/bootstrap` | `LIVE_CORE` | IT / SUPER_ADMIN · src: `src/routes/public/operations.ts` | Runtime bootstrap metadata. |
| `sys-2` | `devops` | System Runtime Metrics | `api.admin.system.metrics()` | `GET /v1/sys/metrics` | `LIVE_CORE` | IT / SUPER_ADMIN · src: `src/routes/public/operations.ts` | Runtime subsystem telemetry. |
| `sys-3` | `devops` | Transaction Secure Sign | `api.admin.system.secureSign(body)` | `POST /v1/transactions/secure-sign` | `LIVE_CORE` | Authorized Staff · Step-Up MFA · src: `src/routes/public/operations.ts` | Cryptographic transaction signing endpoint. |

### 2. Auth & Global Chrome (auth, global)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `auth-1` | `auth` | Session Bootstrap | `api.auth.session()` | `GET /auth/session` | `LIVE_CORE` | HttpOnly Cookie · src: `server/portal-bff.ts` | Reads authoritative server-side SSO session and permissions. |
| `auth-2` | `auth` | Sign Out | `api.auth.logout()` | `POST /auth/logout` | `LIVE_CORE` | HttpOnly Cookie · src: `server/portal-bff.ts` | Revokes Redis session and clears cookie. |
| `auth-3` | `auth` | Sensitive Action Verify | `api.auth.verifySensitiveAction(body)` | `POST /v1/auth/verify` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/authUser.ts` | Legacy Core sensitive action verification. |
| `auth-4` | `auth` | Step-Up MFA Challenge | `api.admin.security.requestStepUpChallenge(body)` | `POST /v1/auth/step-up/challenge` | `PROPOSED_CORE` | Authenticated Staff | Issues WebAuthn/TOTP challenge bound to action + target. |
| `auth-5` | `auth` | Step-Up MFA Verify | `api.admin.security.verifyStepUpChallenge(body)` | `POST /v1/auth/step-up/verify` | `PROPOSED_CORE` | Authenticated Staff | Issues short-lived step-up token for x-orbi-step-up-token. |
| `glb-1` | `global` | Operator Alert Bell (List) | `api.admin.operatorAlerts.list(query)` | `GET /v1/admin/operator-alerts` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/operations.ts` | Loads live operational alert feed in header bell. |
| `glb-2` | `global` | Operator Alert Bell (Mark Read) | `api.admin.operatorAlerts.markRead(id)` | `PATCH /v1/admin/operator-alerts/:id/read` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/operations.ts` | Marks alert read. |
| `glb-3` | `global` | Operator Alert Bell (Resolve) | `api.admin.operatorAlerts.resolve(id, body)` | `PATCH /v1/admin/operator-alerts/:id/resolve` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/operations.ts` | Resolves operational alert with rationale. |
| `glb-4` | `global` | Profile Modal — Update Profile | `api.admin.portalConfig.updateMyProfile(body)` | `PATCH /v1/admin/me/profile` | `PROPOSED_CORE` | Authenticated Staff | Updates operator profile details and avatar. |
| `glb-5` | `global` | Profile Modal — Change Password | `api.admin.portalConfig.changeMyPassword(body)` | `POST /v1/admin/me/password` | `PROPOSED_CORE` | Authenticated Staff · Step-Up MFA | Changes operator credential via IdP. |
| `glb-6` | `global` | Profile Modal — Active Sessions | `api.admin.portalConfig.listMySessions()` | `GET /v1/admin/me/sessions` | `PROPOSED_CORE` | Authenticated Staff | Lists operator active sessions/devices. |
| `glb-7` | `global` | Profile Modal — Revoke Other Sessions | `api.admin.portalConfig.revokeOtherSessions()` | `POST /v1/admin/me/sessions/revoke-others` | `PROPOSED_CORE` | Authenticated Staff · Step-Up MFA | Terminates all other active operator sessions. |

### 3. Command: Overview, Platform Wealth, Analytics, Control Map

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cmd-1` | `dashboard` | Executive Balances Card | `api.admin.balances()` | `GET /api/admin/balances` | `LIVE_CORE` | Admin / Finance · src: `src/routes/admin/index.ts` | Aggregated platform, vault, and safeguarding balances. |
| `cmd-2` | `dashboard` | Daily Movement Chart | `api.admin.dailyMovements(query)` | `GET /api/admin/metrics/daily-movements` | `LIVE_CORE` | Admin / Finance · src: `src/routes/admin/index.ts` | Daily inflow/outflow time series. |
| `cmd-3` | `dashboard` | Overview Summary | `api.finance.dashboard()` | `GET /v1/dashboard` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/coreFinance.ts` | Overview command KPIs. |
| `pw-1` | `platform-wealth` | Wealth Summary Card | `api.admin.platformWealth.summary()` | `GET /v1/admin/platform-wealth/summary` | `PROPOSED_CORE` | Finance / Audit | Own equity vs safeguarded customer funds. |
| `pw-2` | `platform-wealth` | Revenue Sources List | `api.admin.platformWealth.revenueEntries(query)` | `GET /v1/admin/platform-wealth/revenue-entries` | `PROPOSED_CORE` | Finance / Audit | Lists revenue entries by income source. |
| `pw-3` | `platform-wealth` | Record Revenue Entry (`recordPlatformWealthEntry`) | `api.admin.platformWealth.recordEntry(body, key)` | `POST /v1/admin/platform-wealth/revenue-entries` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, ACCOUNTANT · Idempotent | Books platform revenue recognition entry. |
| `pw-4` | `platform-wealth` | Sweep Profit to Reserves (`sweepProfitToReserves`) | `api.admin.platformWealth.sweepProfitToReserves(body, key)` | `POST /v1/admin/platform-wealth/sweep-to-reserves` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, ACCOUNTANT · Step-Up MFA · Idempotent | Sweeps retained profit into institutional reserve pool. |
| `pw-5` | `platform-wealth` | Pass-Through Obligations List | `api.admin.platformWealth.obligations(query)` | `GET /v1/admin/platform-wealth/obligations` | `PROPOSED_CORE` | Finance / Audit | Lists ring-fenced tax/commission/levy obligations. |
| `pw-6` | `platform-wealth` | Record Pass-Through Collection (`recordPassThroughCollection`) | `api.admin.platformWealth.recordPassThroughCollection(body, key)` | `POST /v1/admin/platform-wealth/obligations/collect` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, ACCOUNTANT · Idempotent | Records newly collected tax or partner obligation. |
| `pw-7` | `platform-wealth` | Remit Pass-Through Obligation (`remitPassThroughObligation`) | `api.admin.platformWealth.settleObligation(id, body, key)` | `POST /v1/admin/platform-wealth/obligations/:id/settle` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, ACCOUNTANT · Step-Up MFA · Idempotent | Remits ring-fenced obligation to authority/partner. |
| `anl-1` | `analytics` | Analytics Overview KPIs | `api.admin.analytics.overview(query)` | `GET /v1/admin/analytics/overview` | `PROPOSED_CORE` | Finance / Risk / Audit | Margin, safeguarding, and efficiency KPIs. |
| `anl-2` | `analytics` | P&L & Margin Chart | `api.admin.analytics.pnlSeries(query)` | `GET /v1/admin/analytics/pnl-series` | `PROPOSED_CORE` | Finance / Risk / Audit | Bars, cumulative, and margin % series. |
| `anl-3` | `analytics` | Unit Economics Tab | `api.admin.analytics.unitEconomics(query)` | `GET /v1/admin/analytics/unit-economics` | `PROPOSED_CORE` | Finance / Risk / Audit | Cost (bps), success %, volume per rail. |
| `anl-4` | `analytics` | Revenue Attribution Mix | `api.admin.analytics.revenueAttribution(query)` | `GET /v1/admin/analytics/revenue-attribution` | `PROPOSED_CORE` | Finance / Risk / Audit | Revenue mix donut and attribution table. |
| `anl-5` | `analytics` | Stress Testing Tab | `api.admin.analytics.stressTest(query)` | `GET /v1/admin/analytics/stress-test` | `PROPOSED_CORE` | Finance / Risk / Audit | Combined FX + outflow shock modeling. |
| `anl-6` | `analytics` | Health Ratios Tab | `api.admin.analytics.ratios()` | `GET /v1/admin/analytics/ratios` | `PROPOSED_CORE` | Finance / Risk / Audit | Optimal/Watch/Critical health benchmarks. |
| `fop-1` | `feature-operations` | Control Map Registry | `api.admin.featureOperations.getControlMap()` | `GET /v1/admin/feature-operations/map` | `PROPOSED_CORE` | Admin / IT / Audit | Maps all platform controls and ownership. |

### 4. Approvals & Exceptions (approvals)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `apr-1` | `approvals` | List Approvals Queue | `api.admin.financialApprovals.list(query)` | `GET /api/admin/financial-approvals` | `LIVE_CORE` | Approver Roles · src: `src/routes/admin/index.ts` | Pending and resolved maker-checker queue. |
| `apr-2` | `approvals` | Request Dual-Control Action (`requestDualControlAction`) | `api.admin.financialApprovals.create(body, key)` | `POST /api/admin/financial-approvals` | `LIVE_CORE` | Maker Roles · Idempotent · src: `src/routes/admin/index.ts` | Creates dual/triple-control approval ticket. |
| `apr-3` | `approvals` | Approve / Reject Request (`resolveApproval`) | `api.admin.financialApprovals.{approve,reject}(id, body, key)` | `POST /api/admin/financial-approvals/:id/{approve,reject}` | `LIVE_CORE` | Checker Roles (SoD) · Step-Up MFA · Idempotent · src: `src/routes/admin/index.ts` | Records checker decision (remove superAdminOverride in Core). |
| `apr-4` | `approvals` | Financial Exceptions Queue | `api.admin.financialExceptions.list(query)` | `GET /v1/admin/financial-exceptions` | `LIVE_CORE` | Admin / Finance / Audit · src: `src/routes/public/adminOps.ts` | Stuck or mismatched financial exceptions. |
| `apr-5` | `approvals` | Assign / Resolve Exception | `api.admin.financialExceptions.{assign,requestResolution,respondResolution}` | `POST /v1/admin/financial-exceptions*` | `LIVE_CORE` | Admin / Finance / Checker · Step-Up MFA · src: `src/routes/public/adminOps.ts` | Assigns exception and executes dual-control resolution. |

### 5. Financial Controls & Global Emergency Lock (financial-controls)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `fc-1` | `financial-controls` | Read Global Emergency Lock | `api.admin.financialControls.getGlobalLock()` | `GET /v1/admin/controls/global-lock` | `PROPOSED_CORE` | View Policy Roles | Returns current emergency lock state and scopes. |
| `fc-2` | `financial-controls` | Trigger Global Emergency Lock (`triggerGlobalEmergencyLock`) | `api.admin.financialControls.triggerGlobalLock(body, key)` | `POST /v1/admin/controls/global-lock/trigger` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, RISK_OFFICER · Step-Up MFA · Idempotent | Halts selected transaction scopes across Core workers. |
| `fc-3` | `financial-controls` | Unlock Global Emergency Lock (`unlockGlobalEmergencyLock`) | `api.admin.financialControls.unlockGlobalLock(body, key)` | `POST /v1/admin/controls/global-lock/unlock` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, RISK_OFFICER · Step-Up MFA · Idempotent | Releases emergency lock with MFA + clearance note. |
| `fc-4` | `financial-controls` | List Rail Circuit Breakers | `api.admin.financialControls.listRailCircuitBreakers()` | `GET /v1/admin/controls/circuit-breakers` | `PROPOSED_CORE` | View Policy Roles | Reads OPEN/THROTTLED/HALTED states and caps. |
| `fc-5` | `financial-controls` | Update Rail Circuit Breaker (`updateRailCircuitBreaker`) | `api.admin.financialControls.updateRailCircuitBreaker(id, body)` | `PATCH /v1/admin/controls/circuit-breakers/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, RISK_OFFICER · Step-Up MFA | Toggles breaker status and limit thresholds. |
| `fc-6` | `financial-controls` | List Velocity Limits | `api.admin.financialControls.listVelocityLimits()` | `GET /v1/admin/controls/velocity-limits` | `PROPOSED_CORE` | View Policy Roles | Reads segment velocity limit rules. |
| `fc-7` | `financial-controls` | Update Velocity Limit (`updateVelocityLimitRule`) | `api.admin.financialControls.updateVelocityLimit(id, body)` | `PATCH /v1/admin/controls/velocity-limits/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, RISK_OFFICER · Step-Up MFA | Updates caps, dual-control USD trigger, and hard stop. |
| `fc-8` | `financial-controls` | List Reserve Policies | `api.admin.financialControls.listReservePolicies()` | `GET /v1/admin/controls/reserve-policies` | `PROPOSED_CORE` | View Policy Roles | Reads safeguarding and liquidity floor policies. |
| `fc-9` | `financial-controls` | Update Reserve Policy (`updateReservePolicy`) | `api.admin.financialControls.updateReservePolicy(id, body)` | `PATCH /v1/admin/controls/reserve-policies/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, RISK_OFFICER · Step-Up MFA | Updates target, warning, hard floor, and auto-sweep. |
| `fc-10` | `financial-controls` | Redemption Stress Test Chart | `api.admin.financialControls.getStressTest(query)` | `GET /v1/admin/controls/stress-test` | `PROPOSED_CORE` | View Policy Roles | Liquidity coverage ratio under shock %. |
| `fc-11` | `financial-controls` | Control Enforcement Events Tab | `api.admin.financialControls.listControlEvents(query)` | `GET /v1/admin/controls/events` | `PROPOSED_CORE` | View Policy Roles | Immutable log of lock/unlock/blocked events. |

### 6. Accounting & Reconciliation (accounting, reconciliation)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `acc-1` | `accounting` | List Chart of Accounts | `api.admin.accounting.chartOfAccounts.list()` | `GET /v1/admin/accounting/accounts` | `PROPOSED_CORE` | Finance / Audit | Reads GL accounts and balances. |
| `acc-2` | `accounting` | Add GL Account (`addGlAccount`) | `api.admin.accounting.chartOfAccounts.create(body)` | `POST /v1/admin/accounting/accounts` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates a new GL account code. |
| `acc-3` | `accounting` | Post Journal Entry (`postJournalEntry`) | `api.admin.accounting.journals.create(body, key)` | `POST /v1/admin/accounting/journals` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Step-Up MFA · Idempotent | Posts balanced double-entry journal. |
| `acc-4` | `accounting` | Reverse Journal Entry (`reverseJournalEntry`) | `api.admin.accounting.journals.reverse(id, body, key)` | `POST /v1/admin/accounting/journals/:id/reverse` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Step-Up MFA · Idempotent | Posts reversing journal entry. |
| `acc-5` | `accounting` | Approve Pending Journal (`approvePendingJournal`) | `api.admin.accountingExtras.approveJournal(id, body, key)` | `POST /v1/admin/accounting/journals/:id/approve` | `PROPOSED_CORE` | Checker Finance Roles · Step-Up MFA · Idempotent | Approves and posts pending manual journal. |
| `acc-6` | `accounting` | Trial Balance & Statements | `api.admin.accounting.statements.{balanceSheet,incomeStatement,cashFlow}` | `GET /v1/admin/accounting/statements/*` | `PROPOSED_CORE` | Finance / Audit | Balance sheet, P&L, cash flow, trial balance. |
| `acc-7` | `accounting` | AP — Record Vendor Bill (`recordVendorBill`) | `api.admin.accounting.ap.createBill(body)` | `POST /v1/admin/accounting/ap/bills` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates accounts payable vendor bill. |
| `acc-8` | `accounting` | AP — Approve Vendor Bill (`approveVendorBill`) | `api.admin.accounting.ap.approveBill(id, body)` | `POST /v1/admin/accounting/ap/bills/:id/approve` | `PROPOSED_CORE` | Checker Finance Roles | Approves vendor bill for disbursement. |
| `acc-9` | `accounting` | AP — Pay Vendor Bill (`payVendorBill`) | `api.admin.accounting.ap.payBill(id, body, key)` | `POST /v1/admin/accounting/ap/bills/:id/pay` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Step-Up MFA · Idempotent | Settles AP bill and posts GL payment journal. |
| `acc-10` | `accounting` | AR — Create Invoice (`createCustomerInvoice`) | `api.admin.accounting.ar.createInvoice(body)` | `POST /v1/admin/accounting/ar/invoices` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates AR customer invoice. |
| `acc-11` | `accounting` | AR — Send Invoice (`sendCustomerInvoice`) | `api.admin.accountingExtras.sendInvoice(id, body)` | `POST /v1/admin/accounting/ar/invoices/:id/send` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Issues and dispatches invoice to customer. |
| `acc-12` | `accounting` | AR — Record Payment Receipt (`recordInvoicePayment`) | `api.admin.accounting.ar.recordReceipt(id, body, key)` | `POST /v1/admin/accounting/ar/invoices/:id/receipts` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Idempotent | Applies partial/full receipt to invoice. |
| `acc-13` | `reconciliation` | Recon — Add Bank Statement Line (`addBankStatementLine`) | `api.admin.accountingExtras.addStatementLine(body)` | `POST /v1/admin/accounting/reconciliation/statements/lines` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Adds manual/imported bank statement line. |
| `acc-14` | `reconciliation` | Recon — Match Statement Line (`matchBankStatementLine`) | `api.admin.accounting.reconciliation.manualMatch(id, body)` | `POST /v1/admin/accounting/reconciliation/statements/:id/match` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Links statement line to GL journal. |
| `acc-15` | `reconciliation` | Recon — Auto-Match Lines (`autoMatchBankLines`) | `api.admin.accounting.reconciliation.autoMatch(body)` | `POST /v1/admin/accounting/reconciliation/auto-match` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Runs rule-based statement matching. |
| `acc-16` | `reconciliation` | Recon — Complete Sign-Off (`completeAccountReconciliation`) | `api.admin.accounting.reconciliation.signOff(body)` | `POST /v1/admin/accounting/reconciliation/sign-off` | `PROPOSED_CORE` | ACCOUNTANT, SUPER_ADMIN · Step-Up MFA | Locks reconciliation sign-off for account/period. |
| `acc-17` | `accounting` | Assets — Register Fixed Asset (`registerFixedAsset`) | `api.admin.accounting.fixedAssets.create(body)` | `POST /v1/admin/accounting/fixed-assets` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Adds capital asset to register. |
| `acc-18` | `accounting` | Assets — Run Depreciation (`runMonthlyDepreciation`) | `api.admin.accounting.fixedAssets.runDepreciation(body, key)` | `POST /v1/admin/accounting/fixed-assets/depreciate` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Idempotent | Posts monthly SL/DDB depreciation batch. |
| `acc-19` | `accounting` | Assets — Dispose Fixed Asset (`disposeFixedAsset`) | `api.admin.accounting.fixedAssets.dispose(id, body)` | `POST /v1/admin/accounting/fixed-assets/:id/dispose` | `PROPOSED_CORE` | ACCOUNTANT, SUPER_ADMIN · Step-Up MFA | Records asset disposal and gain/loss journal. |
| `acc-20` | `accounting` | Budgets — Save Line (`saveBudgetLine`) | `api.admin.accounting.budgets.upsert(body)` | `PUT /v1/admin/accounting/budgets` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates or updates budget allocation. |
| `acc-21` | `accounting` | Budgets — Delete Line (`deleteBudgetLine`) | `api.admin.accountingExtras.deleteBudgetLine(id)` | `DELETE /v1/admin/accounting/budgets/:id` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Removes budget line. |
| `acc-22` | `accounting` | Tax — Save Rate Config (`saveTaxRateConfig`) | `api.admin.accounting.tax.upsertRate(body)` | `PUT /v1/admin/accounting/tax/rates` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates or edits VAT/GST/sales tax code. |
| `acc-23` | `accounting` | Tax — Toggle Rate Status (`toggleTaxRateStatus`) | `api.admin.accountingExtras.toggleTaxRateStatus(id, body)` | `PATCH /v1/admin/accounting/tax/rates/:id/status` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Enables or disables tax rate code. |
| `acc-24` | `accounting` | Periods — Toggle Checklist Item (`toggleFiscalChecklistItem`) | `api.admin.accounting.fiscalPeriods.updateChecklist(id, body)` | `PATCH /v1/admin/accounting/fiscal-periods/:id/checklist` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Updates month-end close checklist item. |
| `acc-25` | `accounting` | Periods — Close / Reopen Period (`updateFiscalPeriodStatus`) | `api.admin.accounting.fiscalPeriods.{close,reopen}(id, body)` | `POST /v1/admin/accounting/fiscal-periods/:id/{close,reopen}` | `PROPOSED_CORE` | ACCOUNTANT, SUPER_ADMIN · Step-Up MFA | Locks or reopens accounting period. |
| `acc-26` | `accounting` | Periods — Run Closing Entry (`runPeriodClosingEntry`) | `api.admin.accountingExtras.runPeriodClosingEntry(id, body, key)` | `POST /v1/admin/accounting/fiscal-periods/:id/closing-entry` | `PROPOSED_CORE` | ACCOUNTANT, SUPER_ADMIN · Step-Up MFA · Idempotent | Posts P&L closing entry to retained earnings. |
| `acc-27` | `accounting` | Recurring — Save Template (`saveRecurringJournal`) | `api.admin.accounting.recurringJournals.create(body)` | `POST /v1/admin/accounting/recurring-journals` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Creates/updates recurring journal schedule. |
| `acc-28` | `accounting` | Recurring — Toggle Active (`toggleRecurringJournalStatus`) | `api.admin.accounting.recurringJournals.toggle(id, body)` | `PATCH /v1/admin/accounting/recurring-journals/:id` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN | Pauses or resumes recurring schedule. |
| `acc-29` | `accounting` | Recurring — Run Now (`runRecurringJournalNow`) | `api.admin.accounting.recurringJournals.runNow(id, key)` | `POST /v1/admin/accounting/recurring-journals/:id/run` | `PROPOSED_CORE` | ACCOUNTANT, ADMIN, SUPER_ADMIN · Idempotent | Executes recurring template immediately. |

### 7. Treasury, FX Desk, Fees & Autopilot

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `trs-1` | `treasury` | List Operational Accounts | `api.admin.operationalAccounts.list(query)` | `GET /api/admin/platform-operational-accounts` | `LIVE_CORE` | Finance / Admin · src: `src/routes/admin/index.ts` | Lists safeguarding & operational accounts. |
| `trs-2` | `treasury` | Record Account Movement (Fund/Payout/Refund) (`recordAccountMovement`) | `api.admin.operationalAccounts.{fund,payout,refund}(id, body, key)` | `POST /api/admin/platform-operational-accounts/:id/{fund,payout,refund}` | `LIVE_CORE` | Approval Required · Step-Up MFA · Idempotent · src: `src/routes/admin/index.ts` | Executes movement (must enforce Emergency Lock). |
| `trs-3` | `treasury` | Institutional Bank Accounts | `api.admin.providers.institutionalAccounts(query)` | `GET /api/admin/institutional-payment-accounts` | `LIVE_CORE` | Finance / Admin · src: `src/routes/admin/index.ts` | External partner bank account links. |
| `fx-1` | `fx-desk` | FX Rates & Corridors (`updateFxCorridor`) | `api.admin.fxDesk.saveCorridors(body)` | `PUT /v1/admin/config/fx/corridors` | `LIVE_CORE` | Admin / Treasury · src: `src/routes/public/operations.ts` | Reads/saves FX corridors, margins, exposure. |
| `fx-2` | `fx-desk` | FX Margins, Exposure, LP Health, Recon | `api.admin.fxDesk.{margins,exposure,providersHealth,reconciliation}` | `GET /v1/admin/config/fx/*` | `LIVE_CORE` | Admin / Treasury · src: `src/routes/public/operations.ts` | FX pricing margins, exposure caps, LP health & recon. |
| `fee-1` | `fees` | Create Fee Rule (`createFeeRule`) | `api.admin.providers.createPlatformFee(body)` | `POST /api/admin/platform-fees` | `LIVE_CORE` | Admin / Finance · src: `src/routes/admin/index.ts` | Adds tiered platform fee rule. |
| `fee-2` | `fees` | Update Fee Rule (`updateFeeRule`) | `api.admin.providers.updatePlatformFee(id, body)` | `PATCH /api/admin/platform-fees/:id` | `LIVE_CORE` | Admin / Finance · src: `src/routes/admin/index.ts` | Updates fee rule rates, caps, or status. |
| `ap-1` | `autopilot` | Run Reconciliation / Reports | `api.admin.reconciliation.{run,reports}` | `POST /v1/admin/reconciliation/{run,reports}` | `LIVE_CORE` | Admin / Finance · src: `src/routes/public/operations.ts` | On-demand ledger reconciliation. |
| `ap-2` | `autopilot` | Update Autopilot Rule (`updateAutopilotRule`) | `api.admin.autopilot.updateRule(id, body)` | `PATCH /v1/admin/autopilot/rules/:id` | `PROPOSED_CORE` | Admin / Ops | Updates stale tx detection/resolution rule. |

### 8. Customer Services (users, wallets, transactions, escrow, wealth, enterprise, merchants, agents, service-actors)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `usr-1` | `users` | Search / Register Managed User (`registerManagedUser`) | `api.admin.users.registerManaged(body)` | `POST /v1/admin/users/register` | `LIVE_CORE` | USER_ADMIN_ROLES · src: `src/routes/public/adminOps.ts` | Onboards managed customer profile. |
| `usr-2` | `users` | Freeze / Restore User Status (`updateUserStatus`) | `api.admin.users.updateStatus(id, body)` | `PATCH /v1/admin/users/:id/status` | `LIVE_CORE` | USER_ADMIN_ROLES · Step-Up MFA · src: `src/routes/public/adminOps.ts` | Changes account status with audit reason. |
| `usr-3` | `users` | Update User KYC Tier (`updateUserKyc`) | `api.admin.userOps.updateKyc(id, body)` | `PATCH /v1/admin/users/:id/kyc` | `PROPOSED_CORE` | KYC / Risk Roles | Adjusts user KYC verification state/tier. |
| `usr-4` | `users` | Update User Limit (`updateUserLimit`) | `api.admin.userOps.updateLimit(id, body)` | `PATCH /v1/admin/users/:id/limits` | `PROPOSED_CORE` | Risk / Admin Roles | Sets per-user daily/monthly transaction limit. |
| `usr-5` | `users` | User Wallet — Adjust Balance (`adjustUserWallet`) | `api.admin.userOps.adjustWallet(userId, walletId, body, key)` | `POST /v1/admin/users/:userId/wallets/:walletId/adjust` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Controlled wallet credit/debit adjustment. |
| `usr-6` | `users` | User Wallet — Hold Funds (`holdUserWalletFunds`) | `api.admin.userOps.holdWalletFunds(userId, walletId, body, key)` | `POST /v1/admin/users/:userId/wallets/:walletId/holds` | `PROPOSED_CORE` | Risk / Finance / Admin · Idempotent | Places/releases funds hold on wallet. |
| `usr-7` | `users` | User Wallet — Lock/Freeze Status (`updateUserWalletStatus`) | `api.admin.userOps.updateWalletStatus(userId, walletId, body)` | `PATCH /v1/admin/users/:userId/wallets/:walletId/status` | `PROPOSED_CORE` | Risk / Admin | Locks, freezes, or activates customer wallet. |
| `usr-8` | `users` | Revoke User Device (`revokeUserDevice`) | `api.admin.userOps.revokeDevice(userId, deviceId, body)` | `POST /v1/admin/users/:userId/devices/:deviceId/revoke` | `PROPOSED_CORE` | Support / Risk / Admin | Revokes trusted device session. |
| `usr-9` | `users` | Add Support Note (`addUserNote`) | `api.admin.userOps.addNote(userId, body)` | `POST /v1/admin/users/:userId/notes` | `PROPOSED_CORE` | Support / Risk / Admin | Appends internal case note to customer profile. |
| `usr-10` | `users` | Escalate User to Risk (`escalateUserToRisk`) | `api.admin.userOps.escalateToRisk(userId, body)` | `POST /v1/admin/users/:userId/escalate-risk` | `PROPOSED_CORE` | Support / Risk / Fraud | Creates risk alert case from user profile. |
| `usr-11` | `users` | Audited PII Reveal | `api.admin.security.revealPii(body)` | `POST /v1/admin/security/pii-reveal` | `PROPOSED_CORE` | JIT Ticket + MFA · Step-Up MFA | Unmasks masked PII field server-side with audit. |
| `wlt-1` | `wallets` | List / Create / Lock / Unlock Wallets | `api.finance.{wallets,createWallet,lockWallet,unlockWallet}` | `GET /v1/wallets*` | `LIVE_CORE` | Authenticated Staff · src: `src/routes/public/coreFinance.ts` | Core wallet directory and lock controls. |
| `wlt-2` | `wallets` | Wallet Forensics | `api.monitor.walletForensics(walletId)` | `GET /api/admin/monitor/wallet-forensics/:walletId` | `LIVE_CORE` | BFF Monitor Key Only · src: `src/routes/public/index.ts` | Forensic wallet integrity check. |
| `tx-1` | `transactions` | List / Summary / Ledger | `api.admin.transactions.{list,summary,ledger}` | `GET /v1/admin/transactions*` | `LIVE_CORE` | TRANSACTION_OVERVIEW_ROLES · src: `src/routes/public/adminOps.ts` | Paginated stream, summaries, and double-entry legs. |
| `tx-2` | `transactions` | Create Manual Transaction (`createPortalTransaction`) | `api.admin.transactionsOps.createManual(body, key)` | `POST /v1/admin/transactions` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Creates manual portal transaction entry. |
| `tx-3` | `transactions` | Hold / Reverse / Update Status (`updateTransactionStatus`) | `api.admin.transactions.{lock,reverse} / transactionsOps.updateStatus` | `POST /v1/admin/transactions/:id/{lock,reverse,status}` | `LIVE_CORE` | TRANSACTION_REVIEW_ROLES · Step-Up MFA · Idempotent · src: `src/routes/public/adminOps.ts` | Updates status, places hold, or reverses transaction. |
| `tx-4` | `transactions` | Request Transaction Approval (`requestTransactionApproval`) | `api.admin.transactionsOps.requestApproval(id, body)` | `POST /v1/admin/transactions/:id/request-approval` | `PROPOSED_CORE` | Maker Roles | Escalates transaction mutation to approval queue. |
| `esc-1` | `escrow` | Create Escrow (`createEscrow`) | `api.admin.escrow.create(body, key)` | `POST /v1/escrow/create` | `LIVE_CORE` | Escrow Roles · Idempotent · src: `src/routes/public/operations.ts` | Creates new escrow contract. |
| `esc-2` | `escrow` | Transition Escrow (Accept/Release/Refund/Dispute) (`transitionEscrow`) | `api.admin.escrow.{accept,release,refund,dispute}` | `POST /v1/escrow/{accept,release,refund,dispute}` | `LIVE_CORE` | Escrow Roles · Step-Up MFA · Idempotent · src: `src/routes/public/operations.ts` | Executes escrow state-machine transition. |
| `wlth-1` | `wealth` | Wealth Operations Overview | `api.admin.wealth.operations()` | `GET /v1/admin/wealth/operations` | `LIVE_CORE` | Admin / Wealth · src: `src/routes/public/adminOps.ts` | Goals, bill reserves, shared pots, shared budgets. |
| `wlth-2` | `wealth` | Update Wealth Product (`updateWealthProduct`) | `api.admin.infraOps.updateWealthProduct(id, body)` | `PATCH /v1/admin/wealth/products/:id` | `PROPOSED_CORE` | Admin / Wealth | Updates APY, limits, or availability of wealth product. |
| `wlth-3` | `wealth` | Update Wealth Position Status (`updateWealthPositionStatus`) | `api.admin.infraOps.updateWealthPositionStatus(id, body)` | `PATCH /v1/admin/wealth/positions/:id/status` | `PROPOSED_CORE` | Admin / Wealth | Freezes, liquidates, or restores position. |
| `ent-1` | `enterprise` | Register Organization (`registerOrganization`) | `api.admin.enterprise.createOrganization(body)` | `POST /v1/enterprise/organizations` | `LIVE_CORE` | Admin / Enterprise · src: `src/routes/public/operations.ts` | Onboards new enterprise organization. |
| `ent-2` | `enterprise` | Resolve Org Lifecycle Case (`resolveOrgCase`) | `api.admin.enterpriseOps.resolveCase(id, body)` | `POST /v1/admin/enterprise/cases/:caseId/resolve` | `PROPOSED_CORE` | Admin / Enterprise | Approves or rejects org recovery/reactivation/admin case. |
| `ent-3` | `enterprise` | Update Org Limits (`updateOrgLimits`) | `api.admin.enterpriseOps.updateLimits(orgId, body)` | `PATCH /v1/admin/enterprise/organizations/:orgId/limits` | `PROPOSED_CORE` | Admin / Risk / Treasury | Updates enterprise spending/withdrawal limits. |
| `ent-4` | `enterprise` | Update Org Status (`updateOrganizationStatus`) | `api.admin.enterpriseOps.updateStatus(orgId, body)` | `PATCH /v1/admin/enterprise/organizations/:orgId/status` | `PROPOSED_CORE` | Admin / Risk · Step-Up MFA | Suspends, freezes, or activates enterprise org. |
| `ent-5` | `enterprise` | Adjust Org Wallet (`adjustOrgWallet`) | `api.admin.enterpriseOps.adjustWallet(orgId, walletId, body, key)` | `POST /v1/admin/enterprise/organizations/:orgId/wallets/:walletId/adjust` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Controlled enterprise wallet adjustment. |
| `ent-6` | `enterprise` | Add Org Member (`addOrgMember`) | `api.admin.enterpriseOps.addMember(orgId, body)` | `POST /v1/admin/enterprise/organizations/:orgId/members` | `PROPOSED_CORE` | Admin / Enterprise | Adds authorized signer/member to org. |
| `ent-7` | `enterprise` | Update Org Member (`updateOrgMember`) | `api.admin.enterpriseOps.updateMember(orgId, memberId, body)` | `PATCH /v1/admin/enterprise/organizations/:orgId/members/:memberId` | `PROPOSED_CORE` | Admin / Enterprise | Updates org member role, limit, or active status. |
| `mer-1` | `merchants` | Register Merchant (`registerMerchant`) | `api.admin.merchantsOps.register(body)` | `POST /v1/admin/merchants` | `PROPOSED_CORE` | Admin / B2B Ops | Onboards commercial merchant account. |
| `mer-2` | `merchants` | Update Merchant Status (`updateMerchantStatus`) | `api.admin.merchantsOps.updateStatus(id, body)` | `PATCH /v1/admin/merchants/:id/status` | `PROPOSED_CORE` | Admin / Risk / B2B · Step-Up MFA | Suspends, freezes, or activates merchant. |
| `mer-3` | `merchants` | Update Merchant Fee Rate (`updateMerchantFeeRate`) | `api.admin.merchantsOps.updateFeeRate(id, body)` | `PATCH /v1/admin/merchants/:id/fee-rate` | `PROPOSED_CORE` | Admin / Finance | Overrides negotiated MDR/fee rate. |
| `mer-4` | `merchants` | Merchant Wallet Adjust / Hold / Status (`adjustMerchantWallet`) | `api.admin.merchantsOps.adjustWallet(id, walletId, body, key)` | `POST /v1/admin/merchants/:id/wallets/:walletId/adjust` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Adjusts merchant clearing/reserve wallet balance. |
| `mer-5` | `merchants` | Merchant Wallet Hold Funds (`holdMerchantWalletFunds`) | `api.admin.merchantsOps.holdWalletFunds(id, walletId, body, key)` | `POST /v1/admin/merchants/:id/wallets/:walletId/holds` | `PROPOSED_CORE` | Risk / Finance · Idempotent | Places rolling reserve hold on merchant wallet. |
| `mer-6` | `merchants` | Merchant Wallet Status (`updateMerchantWalletStatus`) | `api.admin.merchantsOps.updateWalletStatus(id, walletId, body)` | `PATCH /v1/admin/merchants/:id/wallets/:walletId/status` | `PROPOSED_CORE` | Risk / Admin | Locks or unlocks merchant wallet. |
| `mer-7` | `merchants` | Settle Merchant Batch (`settleMerchantBatch`) | `api.admin.merchantsOps.settleBatch(id, body, key)` | `POST /v1/admin/merchants/:id/settlements/batch` | `PROPOSED_CORE` | Finance / Admin · Step-Up MFA · Idempotent | Triggers merchant settlement payout batch. |
| `mer-8` | `merchants` | Update Settlement Status (`updateSettlementStatus`) | `api.admin.merchantsOps.updateSettlementStatus(settlementId, body)` | `PATCH /v1/admin/merchants/settlements/:settlementId/status` | `PROPOSED_CORE` | Finance / Admin | Holds, releases, or marks settlement complete. |
| `mer-9` | `merchants` | Merchant Settlement Reports (B2B) | `api.admin.b2b.merchantSettlementReports(query)` | `GET /v1/admin/b2b/merchant-settlement-reports` | `LIVE_CORE` | Admin / Finance / B2B · src: `src/routes/public/adminOps.ts` | Reads/generates merchant settlement reports. |
| `agt-1` | `agents` | Register Agent (`registerAgent`) | `api.admin.agentsOps.register(body)` | `POST /v1/admin/agents` | `PROPOSED_CORE` | Admin / B2B Ops | Onboards cash-in/out field agent. |
| `agt-2` | `agents` | Update Agent Status (`updateAgentStatus`) | `api.admin.agentsOps.updateStatus(id, body)` | `PATCH /v1/admin/agents/:id/status` | `PROPOSED_CORE` | Admin / Risk / B2B · Step-Up MFA | Freezes, suspends, or activates agent. |
| `agt-3` | `agents` | Update Agent Float Policy (`updateAgentFloatPolicy`) | `api.admin.agentsOps.updateFloatPolicy(id, body)` | `PATCH /v1/admin/agents/:id/float-policy` | `PROPOSED_CORE` | Admin / Finance / B2B | Sets minimum/maximum float thresholds. |
| `agt-4` | `agents` | Adjust Agent Float (`adjustAgentFloat`) | `api.admin.agentsOps.adjustFloat(id, body, key)` | `POST /v1/admin/agents/:id/float/adjust` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Credits or debits agent operating float. |
| `agt-5` | `agents` | Create Agent Wallet (`createAgentWallet`) | `api.admin.agentsOps.createWallet(id, body)` | `POST /v1/admin/agents/:id/wallets` | `PROPOSED_CORE` | Admin / B2B Ops | Adds float/commission sub-wallet for agent. |
| `agt-6` | `agents` | Adjust Agent Wallet (`adjustAgentWallet`) | `api.admin.agentsOps.adjustWallet(id, walletId, body, key)` | `POST /v1/admin/agents/:id/wallets/:walletId/adjust` | `PROPOSED_CORE` | Approval Required · Step-Up MFA · Idempotent | Adjusts specific agent wallet balance. |
| `agt-7` | `agents` | Update Agent Wallet Status (`updateAgentWalletStatus`) | `api.admin.agentsOps.updateWalletStatus(id, walletId, body)` | `PATCH /v1/admin/agents/:id/wallets/:walletId/status` | `PROPOSED_CORE` | Risk / Admin | Freezes or restores agent wallet. |
| `agt-8` | `agents` | Transfer Between Agent Wallets (`transferAgentWallet`) | `api.admin.agentsOps.transferWallet(id, body, key)` | `POST /v1/admin/agents/:id/wallets/transfer` | `PROPOSED_CORE` | Finance / B2B / Admin · Idempotent | Moves funds between agent float and commission wallets. |
| `agt-9` | `agents` | Update Agent Activity Status (`updateAgentActivityStatus`) | `api.admin.agentsOps.updateActivityStatus(activityId, body)` | `PATCH /v1/admin/agents/activities/:activityId/status` | `PROPOSED_CORE` | Admin / B2B / Risk | Updates status of cash-in/out activity item. |
| `agt-10` | `agents` | Update Commission Status (`updateCommissionStatus`) | `api.admin.agentsOps.updateCommissionStatus(commissionId, body)` | `PATCH /v1/admin/commissions/:commissionId/status` | `PROPOSED_CORE` | Finance / Admin | Holds, disputes, or pays agent commission. |
| `agt-11` | `service-actors` | Service Actors Alias & Onboarding Review (`reviewServiceAccessRequest`) | `api.admin.serviceAccess.review(id, body)` | `POST /v1/admin/service-access/requests/:id/review` | `LIVE_CORE` | SERVICE_ACCESS_REVIEW_ROLES · src: `src/routes/public/adminOps.ts` | Approves/rejects merchant, agent, and API applications (legacy alias for merchants/agents). |

### 9. Support & Messaging (support, messaging)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `sup-1` | `support` | List / Create Support Case (`createSupportCase`) | `api.admin.support.createTicket(body)` | `POST /v1/admin/support-tickets` | `LIVE_CORE` | SUPPORT_TICKET_VIEW_ROLES · src: `src/routes/public/adminOps.ts` | Opens support, KYC, merchant, or dispute ticket. |
| `sup-2` | `support` | Reply Support Case (`replySupportCase`) | `api.admin.supportOps.replyCase(id, body)` | `POST /v1/admin/support-tickets/:id/replies` | `PROPOSED_CORE` | SUPPORT_TICKET_MANAGE_ROLES | Appends internal/external reply message to ticket. |
| `sup-3` | `support` | Update Case Status (`updateSupportCaseStatus`) | `api.admin.support.updateTicket(id, body)` | `PATCH /v1/admin/support-tickets/:id` | `LIVE_CORE` | SUPPORT_TICKET_MANAGE_ROLES · src: `src/routes/public/adminOps.ts` | Updates ticket status and resolution. |
| `sup-4` | `support` | Assign Support Case (`assignSupportCase`) | `api.admin.supportOps.assignCase(id, body)` | `PATCH /v1/admin/support-tickets/:id/assign` | `PROPOSED_CORE` | SUPPORT_TICKET_MANAGE_ROLES | Assigns ticket owner. |
| `sup-5` | `support` | Update Case Priority (`updateSupportCasePriority`) | `api.admin.supportOps.updatePriority(id, body)` | `PATCH /v1/admin/support-tickets/:id/priority` | `PROPOSED_CORE` | SUPPORT_TICKET_MANAGE_ROLES | Changes SLA priority level. |
| `msg-1` | `messaging` | Create Operator Thread (`createOperatorThread`) | `api.admin.messagingOps.createThread(body)` | `POST /v1/admin/operator-threads` | `PROPOSED_CORE` | STAFF_MESSAGE_SEND_ROLES | Starts internal operator conversation. |
| `msg-2` | `messaging` | Send Thread Message (`sendThreadMessage`) | `api.admin.messagingOps.sendMessage(threadId, body)` | `POST /v1/admin/operator-threads/:threadId/messages` | `PROPOSED_CORE` | STAFF_MESSAGE_SEND_ROLES | Posts message in operator thread. |
| `msg-3` | `messaging` | Mark Thread Read (`markThreadRead`) | `api.admin.messagingOps.markRead(threadId)` | `PATCH /v1/admin/operator-threads/:threadId/read` | `PROPOSED_CORE` | STAFF_MESSAGE_READ_ROLES | Marks operator thread as read. |
| `msg-4` | `messaging` | Delete Operator Thread (`deleteOperatorThread`) | `api.admin.messagingOps.deleteThread(threadId)` | `DELETE /v1/admin/operator-threads/:threadId` | `PROPOSED_CORE` | STAFF_MESSAGE_SEND_ROLES | Deletes an operator conversation thread. |
| `msg-5` | `messaging` | Mark Thread Unread (`markThreadUnread`) | `api.admin.messagingOps.markUnread(threadId)` | `PATCH /v1/admin/operator-threads/:threadId/unread` | `PROPOSED_CORE` | STAFF_MESSAGE_READ_ROLES | Flags thread unread. |
| `msg-6` | `messaging` | Mark All Threads Read (`markAllThreadsRead`) | `api.admin.messagingOps.markAllRead()` | `POST /v1/admin/operator-threads/mark-all-read` | `PROPOSED_CORE` | STAFF_MESSAGE_READ_ROLES | Marks all operator threads read. |
| `msg-7` | `messaging` | Update Thread Priority (`updateThreadPriority`) | `api.admin.messagingOps.updatePriority(threadId, body)` | `PATCH /v1/admin/operator-threads/:threadId/priority` | `PROPOSED_CORE` | STAFF_MESSAGE_SEND_ROLES | Updates thread urgency level. |
| `msg-8` | `messaging` | Add Thread Participant (`addThreadParticipant`) | `api.admin.messagingOps.addParticipant(threadId, body)` | `POST /v1/admin/operator-threads/:threadId/participants` | `PROPOSED_CORE` | STAFF_MESSAGE_SEND_ROLES | Invites staff participant to thread. |
| `msg-9` | `messaging` | Create Notification Template (`createNotificationTemplate`) | `api.admin.messagingOps.createTemplate(body)` | `POST /v1/admin/messaging/templates` | `PROPOSED_CORE` | MARKETING_MESSAGE_ROLES | Creates a notification template in library. |
| `msg-10` | `messaging` | Update Notification Template (`updateNotificationTemplate`) | `api.admin.messagingOps.updateTemplate(id, body)` | `PATCH /v1/admin/messaging/templates/:id` | `PROPOSED_CORE` | MARKETING_MESSAGE_ROLES | Edits template copy and variables. |
| `msg-11` | `messaging` | Toggle Template Status (`toggleTemplateStatus`) | `api.admin.messagingOps.toggleTemplateStatus(id, body)` | `PATCH /v1/admin/messaging/templates/:id/status` | `PROPOSED_CORE` | MARKETING_MESSAGE_ROLES | Activates or pauses template. |
| `msg-12` | `messaging` | Templates List & Broadcast Sends | `api.admin.messaging.{templates,previewTemplate,previewAudience,sendTemplate,sendSystemSms}` | `GET /v1/admin/messaging/*` | `LIVE_CORE` | MARKETING / SYSTEM_SMS · src: `src/routes/public/adminOps.ts` | Live template preview, audience estimate, and send. |
| `otk-1` | `orbi-talk` | Orbi Talk Gateway Live Endpoints (`orbiTalk.sendTemplateBroadcast` / `orbiTalk.sendUrgentSystemSms`) | `api.admin.messaging.{templates,previewTemplate,previewAudience,sendTemplate,sendSystemSms}` | `POST /v1/admin/messaging/*` | `LIVE_CORE` | ADMIN / SUPER_ADMIN / MARKETING / CUSTOMER_CARE / IT · src: `src/routes/public/adminOps.ts` | Official Orbi Talk Gateway catalog, preview, audience resolver, template send, and audited system SMS bypass. |
| `otk-2` | `orbi-talk` | List Promo & Broadcast Campaigns | `api.admin.orbiTalk.listCampaigns(query)` | `GET /v1/admin/orbi-talk/campaigns` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / ADMIN / AUDIT | Lists promotional & transactional broadcast campaigns with delivery metrics. |
| `otk-3` | `orbi-talk` | Schedule Broadcast Campaign (`orbiTalk.sendTemplateBroadcast`) | `api.admin.orbiTalk.createCampaign(body, key)` | `POST /v1/admin/orbi-talk/campaigns` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / ADMIN / IT · Idempotent | Persists and schedules future Orbi Talk broadcast jobs. |
| `otk-4` | `orbi-talk` | Cancel Scheduled Campaign (`orbiTalk.cancelCampaign`) | `api.admin.orbiTalk.cancelCampaign(id)` | `POST /v1/admin/orbi-talk/campaigns/:id/cancel` | `PROPOSED_CORE` | MARKETING / ADMIN / SUPER_ADMIN | Halts queued/scheduled broadcast before dispatch. |
| `otk-5` | `orbi-talk` | Duplicate Campaign Draft (`orbiTalk.duplicateCampaign`) | `api.admin.orbiTalk.duplicateCampaign(id, body)` | `POST /v1/admin/orbi-talk/campaigns/:id/duplicate` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / ADMIN | Clones an existing campaign into a scheduled draft. |
| `otk-6` | `orbi-talk` | List Delivery Logs | `api.admin.orbiTalk.listDispatches(query)` | `GET /v1/admin/orbi-talk/dispatches` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / RISK / AUDIT / ADMIN | Full audit log of generated messages with branch attribution & bypass flag. |
| `otk-7` | `orbi-talk` | Retry Failed Delivery (`orbiTalk.retryDelivery`) | `api.admin.orbiTalk.retryDispatch(id, key)` | `POST /v1/admin/orbi-talk/dispatches/:id/retry` | `PROPOSED_CORE` | IT / CUSTOMER_CARE / ADMIN · Idempotent | Re-queues failed or carrier-throttled Orbi Talk dispatch. |
| `otk-8` | `orbi-talk` | Create Outreach Template (`orbiTalk.createCustomTemplate`) | `api.admin.orbiTalk.createCustomTemplate(body)` | `POST /v1/admin/orbi-talk/templates` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / ADMIN | Creates staff outreach template without overriding official Core events. |
| `otk-9` | `orbi-talk` | Update Outreach Template (`orbiTalk.updateCustomTemplate`) | `api.admin.orbiTalk.updateCustomTemplate(id, body)` | `PATCH /v1/admin/orbi-talk/templates/:id` | `PROPOSED_CORE` | MARKETING / CUSTOMER_CARE / ADMIN | Updates outreach template copy and extracts `{{variables}}`. |
| `otk-10` | `orbi-talk` | Toggle Template Status (`orbiTalk.toggleTemplateStatus`) | `api.admin.orbiTalk.toggleTemplateStatus(id, body)` | `PATCH /v1/admin/orbi-talk/templates/:id/status` | `PROPOSED_CORE` | MARKETING / ADMIN / SUPER_ADMIN | Activates or pauses template in composer. |
| `otk-11` | `orbi-talk` | Import Templates JSON (`orbiTalk.importTemplatesJson`) | `api.admin.orbiTalk.importTemplatesJson(body)` | `POST /v1/admin/orbi-talk/templates/import` | `PROPOSED_CORE` | ADMIN / SUPER_ADMIN / IT · Step-Up MFA | Imports JSON template array enforcing `"name"` key contract. |
| `otk-12` | `orbi-talk` | Re-Sync Official Core Catalog (`orbiTalk.resetOfficialTemplateCatalog`) | `api.admin.orbiTalk.resetOfficialCatalog()` | `POST /v1/admin/orbi-talk/templates/sync` | `PROPOSED_CORE` | ADMIN / SUPER_ADMIN / IT · Step-Up MFA | Resyncs all 100 official Orbi Talk Gateway templates from Core. |

> **Orbi Talk Gateway Naming & Bypass Contract (`Orbi Core/docs/ADMIN_MESSAGING_API.md` & `ORBI_TALK_GATEWAY_TEMPLATES.md`):**
> - JSON storage / import payloads **must** use `"name"` (e.g. `"name": "OTP_Message"`).
> - Dispatch calls to `POST /api/send-template` **must** use `"templateName"` (e.g. `"templateName": "OTP_Message"`).
> - `POST /v1/admin/messaging/send-system-sms` is the **only intentional template bypass**, gated to authorized staff with a mandatory immutable audit reason. Mobile push (`LOW_BALANCE`, etc.) routes through Firebase Admin in Core.

### 10. Risk, Compliance, Identity, Documents, Audit Exports, Logs

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `rsk-1` | `risk` | Risk Alerts & Geo Heatmap | `api.admin.audit.{riskAlerts,geoHeatmap,liveGeo,complianceNodeRiskDensity}` | `GET /v1/admin/risk/*` | `LIVE_CORE` | RISK_REVIEW_ROLES · src: `src/routes/public/adminOps.ts` | Live risk alerts, impossible travel, geo heatmap. |
| `rsk-2` | `risk` | Update Geo Risk Alert (`updateGeoRiskAlert`) | `api.admin.infraOps.updateGeoRiskAlert(id, body)` | `PATCH /v1/admin/risk/alerts/:id` | `PROPOSED_CORE` | RISK_REVIEW_ROLES | Investigates, escalates, or clears risk alert. |
| `rsk-3` | `risk` | SAR/STR — Create Case (`createSarCase`) | `api.admin.complianceWorkflows.sarCases.create(body, key)` | `POST /v1/admin/compliance/sar-cases` | `PROPOSED_CORE` | Anti-tipping-off RBAC · Idempotent | Opens SAR/STR case with legal hold. |
| `rsk-4` | `risk` | SAR/STR — Transition / File / Dismiss (`transitionSarCase`) | `api.admin.complianceWorkflows.sarCases.transition(id, body, key)` | `POST /v1/admin/compliance/sar-cases/:id/transition` | `PROPOSED_CORE` | Anti-tipping-off RBAC + SoD · Step-Up MFA · Idempotent | Moves SAR/STR case with dual-control SoD check. |
| `rsk-5` | `risk` | Sanctions — Run Screening (`runSanctionsScreening`) | `api.admin.complianceWorkflows.sanctions.runScreen(body)` | `POST /v1/admin/compliance/sanctions/screen` | `PROPOSED_CORE` | RISK_OFFICER, FRAUD, ADMIN | Runs OFAC/EU/UN/UK/PEP snapshot screening. |
| `rsk-6` | `risk` | Sanctions — Dispose Match (`disposeSanctionsMatch`) | `api.admin.complianceWorkflows.sanctions.review(id, body)` | `POST /v1/admin/compliance/sanctions/:id/review` | `PROPOSED_CORE` | RISK_OFFICER, FRAUD, ADMIN | Records false-positive clearance or SAR escalation. |
| `rsk-7` | `risk` | GDPR — Create Request (`createGdprRequest`) | `api.admin.complianceWorkflows.gdpr.create(body)` | `POST /v1/admin/compliance/gdpr-requests` | `PROPOSED_CORE` | Compliance / Legal / Admin | Logs Art. 15/16/17 data subject request. |
| `rsk-8` | `risk` | GDPR — Resolve Request (`resolveGdprRequest`) | `api.admin.complianceWorkflows.gdpr.transition(id, body)` | `POST /v1/admin/compliance/gdpr-requests/:id/transition` | `PROPOSED_CORE` | Compliance / Legal / Admin · Step-Up MFA | Executes or defers request under AML legal hold. |
| `kyc-1` | `identity-cases` | Identity Cases Review (`reviewIdentityCase`) | `api.admin.identityCases.decide(caseId, body, key)` | `POST /v1/admin/identity/cases/:caseId/decision` | `LIVE_CORE` | KYC / Admin · Idempotent · src: `src/routes/public/identityOperations.ts` | Records identity review decision. |
| `doc-1` | `documents` | Verify KYC/KYB Document (`reviewDocument`) | `api.admin.documents.verify(id, body)` | `PATCH /v1/admin/documents/:id/verify` | `LIVE_CORE` | DOCUMENT_VERIFICATION_ROLES · src: `src/routes/public/supportOps.ts` | Approves or rejects uploaded KYC document. |
| `aud-1` | `audit-exports` | Create / Respond / Download Export (`createAuditExport`) | `api.admin.auditExports.{create,respond,download}` | `POST /v1/admin/audit-exports*` | `LIVE_CORE` | AUDIT_DECISION_ROLES · Step-Up MFA · Idempotent · src: `src/routes/public/adminOps.ts` | Generates signed regulatory evidence package. |
| `aud-2` | `audit-exports` | Resolve Security Anomaly (`resolveAnomaly`) | `api.admin.security.resolveAnomaly(id, body)` | `POST /v1/admin/security/anomalies/:id/resolve` | `PROPOSED_CORE` | RISK_OFFICER, FRAUD, AUDIT, SUPER_ADMIN | Closes or escalates security anomaly. |
| `log-1` | `logs` | Query Audit Trail | `api.admin.audit.trail(query)` | `GET /v1/admin/audit-trail` | `LIVE_CORE` | STAFF_AUDIT_ROLES · src: `src/routes/public/adminOps.ts` | Queries immutable SHA-256 hash-chained audit logs. |
| `log-2` | `logs` | Record Security Audit Event (`recordSecurityAudit`) | `api.admin.security.recordAuditEvent(body)` | `POST /v1/admin/security/audit-events` | `PROPOSED_CORE` | Authenticated Staff | Writes sensitive client/UI audit event server-side. |
| `log-3` | `logs` | Verify Audit Chain Integrity | `api.admin.security.verifyAuditChain(query)` | `GET /v1/admin/security/audit-chain/verify` | `PROPOSED_CORE` | AUDIT, SUPER_ADMIN | Server-side cryptographic hash-chain check. |

### 11. Administration (staff, config-studio)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `stf-1` | `staff` | Direct Staff Creation (`createStaffMemberDirect`) | `api.admin.staff.create(body)` | `POST /v1/admin/staff` | `LIVE_CORE` | STAFF_ADMIN_ROLES · Step-Up MFA · src: `src/routes/public/adminOps.ts` | Creates staff operator directly in Core. |
| `stf-2` | `staff` | Update Staff Member (`updateStaffMember`) | `api.admin.staff.update(id, body)` | `PATCH /v1/admin/staff/:id` | `LIVE_CORE` | STAFF_ADMIN_ROLES · Step-Up MFA · src: `src/routes/public/adminOps.ts` | Updates staff role, status, or metadata. |
| `stf-3` | `staff` | Invite Staff Member (`inviteStaffMember`) | `api.admin.staffOps.invite(body)` | `POST /v1/admin/staff/invites` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES · Step-Up MFA | Sends onboarding invitation link. |
| `stf-4` | `staff` | Resend Staff Invite (`resendStaffInvite`) | `api.admin.staffOps.resendInvite(id, body)` | `POST /v1/admin/staff/:id/invite/resend` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES | Re-issues pending staff invite email. |
| `stf-5` | `staff` | Activate Invited Staff (`activateInvitedStaff`) | `api.admin.staffOps.activateInvite(id, body)` | `POST /v1/admin/staff/:id/invite/activate` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES | Marks invited operator active. |
| `stf-6` | `staff` | Revoke Staff Invite (`revokeStaffInvite`) | `api.admin.staffOps.revokeInvite(id, body)` | `POST /v1/admin/staff/:id/invite/revoke` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES | Cancels pending staff invitation. |
| `stf-7` | `staff` | Update Access Grants Modal (`updateStaffAccessGrants`) | `api.admin.staffOps.updateAccessGrants(id, body)` | `PUT /v1/admin/staff/:id/access-grants` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Updates fine-grained per-view/export grants. |
| `stf-8` | `staff` | Update Staff Profile (`updateStaffProfile`) | `api.admin.staffOps.updateProfile(id, body)` | `PATCH /v1/admin/staff/:id/profile` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES / Self | Updates staff display profile fields. |
| `stf-9` | `staff` | Request Password Reset (`requestPasswordReset`) | `api.admin.staffOps.requestPasswordReset(id, body)` | `POST /v1/admin/staff/:id/password-reset-request` | `PROPOSED_CORE` | STAFF_ADMIN_ROLES / Self | Triggers IdP password reset link. |
| `cfg-1` | `config-studio` | Config Bootstrap Preview / Commit | `api.admin.config.{bootstrapPreview,bootstrapCommit}` | `POST /api/admin/config/bootstrap` | `LIVE_CORE` | SUPER_ADMIN · Step-Up MFA · src: `src/routes/admin/index.ts` | Two-phase preview & commit for FX/providers/banks. |
| `cfg-2` | `config-studio` | Update Platform Config Entry (`updatePlatformConfig`) | `api.admin.infraOps.updatePlatformConfig(key, body)` | `PATCH /v1/admin/config/entries/:key` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Saves runtime feature flag / config parameter. |
| `cfg-3` | `config-studio` | Login Announcements — Save (`announcement.create`) | `api.admin.portalConfig.saveAnnouncement(body)` | `POST /v1/admin/portal/announcements` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Creates announcement card on login portal. |
| `cfg-4` | `config-studio` | Login Announcements — Update (`announcement.update`) | `api.admin.portalConfig.updateAnnouncement(id, body)` | `PATCH /v1/admin/portal/announcements/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Updates login portal announcement. |
| `cfg-5` | `config-studio` | Login Announcements — Toggle Status (`announcement.toggleStatus`) | `api.admin.portalConfig.toggleAnnouncementStatus(id, body)` | `PATCH /v1/admin/portal/announcements/:id/status` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Activates or pauses login announcement. |
| `cfg-6` | `config-studio` | Login Announcements — Reorder (`announcement.move`) | `api.admin.portalConfig.reorderAnnouncements(orderedIds)` | `PUT /v1/admin/portal/announcements/reorder` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Persists login card display order. |
| `cfg-7` | `config-studio` | Login Announcements — Delete (`announcement.remove`) | `api.admin.portalConfig.deleteAnnouncement(id)` | `DELETE /v1/admin/portal/announcements/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Removes announcement card. |
| `cfg-8` | `config-studio` | Login Announcements — Reset Defaults (`announcement.resetDefaults`) | `api.admin.portalConfig.resetAnnouncements()` | `POST /v1/admin/portal/announcements/reset-defaults` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN | Restores default login announcements. |

### 12. Infrastructure (providers, gateway, offline-gateway, ops-runbooks)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `prv-1` | `providers` | Partners & Routing Rules CRUD | `api.admin.providers.{partners,routingRules,discoverObpPaymentCapabilities}` | `GET /api/admin/{partners,provider-routing-rules}` | `LIVE_CORE` | SUPER_ADMIN, ADMIN, IT · src: `src/routes/admin/index.ts` | Manages partners, routing rules, and OBP capabilities. |
| `prv-2` | `providers` | Update Provider Health/Config (`updateProvider`) | `api.admin.infraOps.updateProvider(id, body)` | `PATCH /v1/admin/providers/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, IT | Updates payment rail provider settings/state. |
| `prv-3` | `providers` | Toggle Routing Rule (`toggleRoutingRule`) | `api.admin.infraOps.toggleRoutingRule(id, body)` | `PATCH /v1/admin/provider-routing-rules/:id/toggle` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, IT | Enables or disables routing rule. |
| `gw-1` | `gateway` | Gateway Readiness & Orders | `api.admin.paymentGatewayReadiness() / api.gateway.*` | `GET /api/admin/payment-gateway/readiness` | `LIVE_CORE` | Admin / IT / Ops · src: `src/routes/admin/index.ts` | Readiness, orders, settlements, refunds, scheduler health. |
| `gw-2` | `gateway` | Update Gateway Endpoint (`updateGatewayEndpoint`) | `api.admin.infraOps.updateGatewayEndpoint(id, body)` | `PATCH /v1/admin/gateway/endpoints/:id` | `PROPOSED_CORE` | SUPER_ADMIN, IT | Updates gateway webhook/ISO20022/REST endpoint state. |
| `gw-3` | `gateway` | API Gateway Security Locks | `api.admin.apiGatewaySecurity.{locks,releaseLock}` | `GET /v1/admin/api-gateway/security/locks*` | `LIVE_CORE` | IT / RISK / SUPER_ADMIN · Step-Up MFA · src: `src/routes/public/operations.ts` | Inspects and releases gateway IP/API locks. |
| `off-1` | `offline-gateway` | Offline Rails Requests | `api.admin.offlineGateway.listRequests(query)` | `GET /v1/admin/offline-gateway/requests` | `PROPOSED_CORE` | Admin / Ops / Finance | Lists USSD, voucher, and bank-slip confirmations. |
| `off-2` | `offline-gateway` | Confirm / Reject / Expire Offline Request (`resolveOfflineRequest`) | `api.admin.offlineGateway.{confirm,reject,expire}` | `POST /v1/admin/offline-gateway/requests/:id/{confirm,reject,expire}` | `PROPOSED_CORE` | Admin / Ops / Finance · Step-Up MFA · Idempotent | Confirms, rejects, or expires offline deposit slip. |
| `ops-1` | `ops-runbooks` | Ops Runbooks & DR Plans | `api.admin.opsConsole.{overview,deploymentPlan,backupPlan,restoreDrillPlan,actions}` | `GET /api/admin/ops/*` | `LIVE_CORE` | BFF Monitor Key / IT · src: `src/routes/public/opsConsole.ts` | Reads DR plans and backup/deploy ops actions. |
| `ops-2` | `ops-runbooks` | Create Ops Runbook Action (`createOpsRunbook`) | `api.admin.opsConsole.createAction(body)` | `POST /api/admin/ops/actions` | `LIVE_CORE` | IT / SUPER_ADMIN · Step-Up MFA · src: `src/routes/public/opsConsole.ts` | Creates dual-control DR/backup/deploy runbook action. |
| `ops-3` | `ops-runbooks` | Transition Ops Runbook (`transitionOpsRunbook`) | `api.admin.infraOps.transitionRunbook(id, body)` | `POST /v1/admin/ops/runbooks/:id/transition` | `PROPOSED_CORE` | IT / SUPER_ADMIN · Step-Up MFA | Approves, cancels, or executes runbook step. |
| `ops-4` | `ops-runbooks` | KMS Health / Diagnose / Rewrap | `api.admin.kms.{health,diagnose,rewrap}` | `GET /v1/admin/kms/*` | `LIVE_CORE` | SUPER_ADMIN, IT · Step-Up MFA · src: `src/routes/public/operations.ts` | KMS diagnostics and confirmed master-key rewrap. |

### 13. Multi-Branch, Departments, Positions & Staff Promotions (branches)

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `br-1` | `branches` | List Branches (Country / Region / Name) | `api.admin.branches.list(query)` | `GET /v1/admin/branches` | `PROPOSED_CORE` | Branch / HQ Roles | Lists all branches with required country, region, name, and active policies. |
| `br-2` | `branches` | Register New Branch (`branch.registerBranch`) | `api.admin.branches.create(body, key)` | `POST /v1/admin/branches` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA · Idempotent | Registers branch with required Country, Region, Branch Name, limits, and optional manager. |
| `br-3` | `branches` | Update Branch Details (`branch.updateBranch`) | `api.admin.branches.update(id, body)` | `PATCH /v1/admin/branches/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN | Updates branch country, region, name, address, phone, currency, and timezone. |
| `br-4` | `branches` | Suspend / Activate Branch (`branch.updateBranchStatus`) | `api.admin.branches.updateStatus(id, body)` | `PATCH /v1/admin/branches/:id/status` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Suspends, restricts, or reactivates a branch with audit rationale. |
| `br-5` | `branches` | Assign / Register Branch Manager (`branch.assignBranchManager`) | `api.admin.branches.assignManager(id, body)` | `POST /v1/admin/branches/:id/manager` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Appoints an existing or newly registered Branch Manager with Branch Admin role scope. |
| `br-6` | `branches` | Update Branch Governance Policy (`branch.updateBranchPolicy`) | `api.admin.branches.updatePolicy(id, body)` | `PATCH /v1/admin/branches/:id/policy` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Sets autonomous limits, cross-branch caps, and HQ escalation thresholds. |
| `br-7` | `branches` | Create Department (`branch.createDepartment`) | `api.admin.branches.createDepartment(body)` | `POST /v1/admin/departments` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Creates HQ-global, multi-branch, or local department. |
| `br-8` | `branches` | Update Department (`branch.updateDepartment`) | `api.admin.branches.updateDepartment(id, body)` | `PATCH /v1/admin/departments/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Updates department scope, mapped branches, head, and HQ approval flag. |
| `br-9` | `branches` | Assign Worker to Branch & Department (`branch.assignWorkerToBranch`) | `api.admin.branches.assignWorker(staffId, body)` | `PUT /v1/admin/branches/assignments/workers/:staffId` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR, BRANCH_MANAGER | Assigns worker to branch, department, manager flag, and cross-branch service rights. |
| `br-10` | `branches` | Assign Client Home Branch (`branch.assignClientHomeBranch`) | `api.admin.branches.assignClientHomeBranch(userId, body)` | `PUT /v1/admin/branches/assignments/clients/:userId` | `PROPOSED_CORE` | Branch / HQ Roles | Sets client home branch for ledger and audit attribution. |
| `br-11` | `branches` | Log Cross-Branch Client Service (`branch.logCrossBranchService`) | `api.admin.branches.logCrossBranchService(body, key)` | `POST /v1/admin/branches/cross-branch/services` | `PROPOSED_CORE` | Branch / Cross-Branch Staff · Idempotent | Services any ORBI client across branches/countries with dual branch attribution and auto HQ escalation. |
| `br-12` | `branches` | Submit HQ Escalation Request (`branch.requestHqEscalation`) | `api.admin.branches.createHqEscalation(body)` | `POST /v1/admin/branches/hq-escalations` | `PROPOSED_CORE` | Branch Manager / Admin | Escalates HQ-only actions to Super Admin approval queue. |
| `br-13` | `branches` | Resolve HQ Escalation (`branch.resolveHqEscalation`) | `api.admin.branches.resolveHqEscalation(id, body, key)` | `POST /v1/admin/branches/hq-escalations/:id/resolve` | `PROPOSED_CORE` | SUPER_ADMIN (HQ) · Step-Up MFA · Idempotent | Approves or rejects branch escalation with mandatory audit rationale. |
| `br-14` | `branches` | Archive / Delete Branch (`branch.deleteBranch`) | `api.admin.branches.remove(id, body)` | `DELETE /v1/admin/branches/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Safely archives a branch and reassigns remaining workers to fallback branch. |
| `br-15` | `branches` | Freeze / Unfreeze Branch Vault (`branch.toggleBranchVaultFreeze`) | `api.admin.branches.toggleVaultFreeze(id, body)` | `PATCH /v1/admin/branches/:id/vault/freeze` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, BRANCH_MANAGER · Step-Up MFA | Halts or releases local cash vault disbursements pending reconciliation. |
| `br-16` | `branches` | Update Branch Vault Balance (`branch.updateBranchVaultBalance`) | `api.admin.branches.updateVaultBalance(id, body)` | `PATCH /v1/admin/branches/:id/vault/balance` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, ACCOUNTANT · Step-Up MFA | Records reconciled physical/liquidity vault balance snapshot for the branch. |
| `br-17` | `branches` | Grant Branch Admin Scope (`branch.grantBranchAdminScope`) | `api.admin.branches.grantManagerAdminScope(id, body)` | `POST /v1/admin/branches/:id/manager/admin-scope` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Confirms local `ADMIN`-equivalent scope for the Branch Manager on their assigned branch. |
| `br-18` | `branches` | Toggle Department Active Status (`branch.updateDepartmentStatus`) | `api.admin.branches.updateDepartmentStatus(id, body)` | `PATCH /v1/admin/departments/:id/status` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR | Activates or pauses an operational department. |
| `br-19` | `branches` | Delete Department (`branch.deleteDepartment`) | `api.admin.branches.deleteDepartment(id)` | `DELETE /v1/admin/departments/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN | Removes an unused department record. |
| `br-20` | `branches` | Link / Unlink Department to Branch (`branch.toggleDepartmentBranch`) | `api.admin.branches.toggleDepartmentBranch(id, body)` | `PATCH /v1/admin/departments/:id/branches` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, BRANCH_MANAGER | Enables or disables a multi-branch department inside a specific branch. |
| `br-21` | `branches` | List Position Templates (Role Groups) | `api.admin.branches.listPositions(query)` | `GET /v1/admin/branches/positions` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR, BRANCH_MANAGER | Lists seniority positions with pre-set RBAC role bundles and approval limits. |
| `br-22` | `branches` | Create Position Template (`branch.createPosition`) | `api.admin.branches.createPosition(body)` | `POST /v1/admin/branches/positions` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR · Step-Up MFA | Defines a new position carrying a pre-configured group of RBAC roles and limits. |
| `br-23` | `branches` | Update Position Template (`branch.updatePosition`) | `api.admin.branches.updatePosition(id, body)` | `PATCH /v1/admin/branches/positions/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR · Step-Up MFA | Edits position seniority level, bundled roles, approval limit, and Branch Admin flag. |
| `br-24` | `branches` | Delete Position Template (`branch.deletePosition`) | `api.admin.branches.deletePosition(id)` | `DELETE /v1/admin/branches/positions/:id` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN · Step-Up MFA | Deletes a custom position template. |
| `br-25` | `branches` | List Staff Promotion History | `api.admin.branches.listPromotions(query)` | `GET /v1/admin/branches/promotions` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR, AUDIT | Returns applied and pending staff promotions with before/after role groups. |
| `br-26` | `branches` | Promote / Transfer Staff (`branch.promoteStaff`) | `api.admin.branches.promoteStaff(body, key)` | `POST /v1/admin/branches/promotions` | `PROPOSED_CORE` | SUPER_ADMIN, ADMIN, HR · Step-Up MFA · Idempotent | Promotes staff from one position to another, auto-merging pre-set role bundle and optionally granting Branch Admin authority. |
| `br-27` | `branches` | Approve / Reject Promotion (`branch.resolvePromotion`) | `api.admin.branches.resolvePromotion(id, body, key)` | `POST /v1/admin/branches/promotions/:id/resolve` | `PROPOSED_CORE` | SUPER_ADMIN (HQ) · Step-Up MFA · Idempotent | Approves or rejects HQ-gated promotions into executive or Branch Manager positions. |

#### Promotion Request Contract (`POST /v1/admin/branches/promotions`)

```json
{
  "staffId": "STF-06",
  "targetPositionId": "POS-BR-MGR",
  "targetBranchId": "BR-ARS-01",
  "targetDepartmentId": "DEP-OPS",
  "applyRoleBundle": true,
  "effectiveDate": "2026-01-05",
  "reason": "Elevated to Arusha Branch Manager with Branch Admin role bundle."
}
```
Server validates actor RBAC, checks whether `targetPosition.requiresHqApproval || targetPosition.scope === 'HQ_GLOBAL' || targetPosition.primaryRole === 'SUPER_ADMIN'`, persists immutable before/after role snapshot (`fromRoleBundle` → `toRoleBundle`), updates `staff.role` + merged `accessGrants` when `APPLIED`, and sets `branch.managerAdminScope = 'BRANCH_ADMIN'` when `targetPosition.isBranchAdmin === true`.

---

### 14. Branch Handoffs & Escalations (`staging-protocol`)

UI label: **Branch Handoffs** (tooltip: *"Route escalations, info briefs, and file uploads from branches to regional hubs and HQ."*). Backwards-compatible internal route slug `staging-protocol`, `localStorage` key `orbi_staging_protocol_v1`, and CSV export filename `orbi-escalations.csv` are preserved unchanged.

**Queue Classification Rules**
- **`All` (default):** All handoffs visible under the operator's branch/HQ access scope.
- **`Escalations Only`:** Items where `isEscalated === true`, `priority` is `HIGH` or `URGENT`, `type === 'ESCALATION_REQUEST'`, `status === 'ESCALATED_TO_HQ'`, or SLA countdown is breached (`OVERDUE`).
- **`Routine Handoffs`:** Non-escalated `INFO_BRIEF`, `DOCUMENT_SUBMISSION`, and `NORMAL`-priority submissions not yet flagged or escalated to HQ.
- **`SLA Overdue`:** Active handoffs past `slaDueAt`.

**Priority, SLA & Status Badge Rules**
- Priorities & SLA targets: **`Urgent`** (`2h`), **`High`** (`8h`), **`Normal`** (`24h`). Legacy stored values (`CRITICAL` → `URGENT`, `ROUTINE` → `NORMAL`) are auto-normalized on read.
- Table status badges: **`Pending HQ Review`** (`ESCALATED_TO_HQ`), **`In Progress`** (`DRAFT`, `SENT_TO_REGIONAL`, `IN_REVIEW`, `NEEDS_MORE_INFO`), **`Resolved`** (`RESOLVED`, `CLOSED`).

| ID | View | Control / Action | SDK Method | Method & Route | Status | Flags & Auth | Function for Backend |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `bhf-1` | `staging-protocol` | List Branch Handoffs & Escalations | `api.admin.branchHandoffs.list(query)` | `GET /v1/admin/branch-handoffs` | `PROPOSED_CORE` | All Staff Roles (branch-scoped) | Filters by `queueFilter` (`ALL\|ESCALATIONS\|ROUTINE\|OVERDUE`), `statusFilter`, `type`, `priority`, `branchId`, `q`. |
| `bhf-2` | `staging-protocol` | Get Handoff Detail, Timeline & Docs | `api.admin.branchHandoffs.get(id)` | `GET /v1/admin/branch-handoffs/:id` | `PROPOSED_CORE` | Origin / Owner Branch / HQ | Returns full handoff cycle, timeline (`PRIORITY_ACCELERATED` included), attachments, and linked ticket. |
| `bhf-3` | `staging-protocol` | Create Branch Handoff (`staging.createPacket`) | `api.admin.branchHandoffs.create(body, key)` | `POST /v1/admin/branch-handoffs` | `PROPOSED_CORE` | All Staff Roles · Idempotent | Creates routine handoff or escalation with SLA target (`24h`/`8h`/`2h`) and optional draft/ticket link. |
| `bhf-4` | `staging-protocol` | Dispatch Draft (`staging.dispatchDraft`) | `api.admin.branchHandoffs.dispatchDraft(id, body)` | `POST /v1/admin/branch-handoffs/:id/dispatch` | `PROPOSED_CORE` | Origin Branch / Creator | Submits saved `DRAFT` handoff to target Regional Hub or HQ Command. |
| `bhf-5` | `staging-protocol` | Post Thread Reply (`staging.addReply`) | `api.admin.branchHandoffs.addReply(id, body)` | `POST /v1/admin/branch-handoffs/:id/replies` | `PROPOSED_CORE` | Origin / Owner Branch / HQ | Appends update and optional attachments inside the handoff conversation. |
| `bhf-6` | `staging-protocol` | Upload Supporting Docs (`staging.addDocuments`) | `api.admin.branchHandoffs.addDocuments(id, body)` | `POST /v1/admin/branch-handoffs/:id/documents` | `PROPOSED_CORE` | Origin / Owner Branch / HQ | Adds categorized receipts, ID scans, audit sheets, or dispute evidence. |
| `bhf-7` | `staging-protocol` | Request More Info (`staging.requestMoreInfo`) | `api.admin.branchHandoffs.requestMoreInfo(id, body)` | `POST /v1/admin/branch-handoffs/:id/request-info` | `PROPOSED_CORE` | Regional Hub / HQ | Transitions handoff to `NEEDS_MORE_INFO` and records clarification prompt. |
| `bhf-8` | `staging-protocol` | Route / Escalate Upward (`staging.escalatePacket`) | `api.admin.branchHandoffs.routeUpward(id, body, key)` | `POST /v1/admin/branch-handoffs/:id/escalate` | `PROPOSED_CORE` | Origin / Owner Branch / HQ · Idempotent | Routes upward (`Local Branch → Regional Hub → HQ`), sets `isEscalated: true`, appends handoff note. |
| `bhf-9` | `staging-protocol` | Raise Priority / Accelerate SLA (`staging.acceleratePacket`) | `api.admin.branchHandoffs.accelerate(id, body, key)` | `POST /v1/admin/branch-handoffs/:id/accelerate` | `PROPOSED_CORE` | Origin / Owner Branch / HQ · Idempotent | Bumps `NORMAL (24h) → HIGH (8h) → URGENT (2h)`, tightens `slaDueAt`, sets `isEscalated: true`, appends `PRIORITY_ACCELERATED` audit event. |
| `bhf-10` | `staging-protocol` | Link Support Ticket (`staging.linkSupportTicket`) | `api.admin.branchHandoffs.linkTicket(id, body)` | `POST /v1/admin/branch-handoffs/:id/link-ticket` | `PROPOSED_CORE` | All Staff Roles | Links a Support Cases ticket (`SUP-...`) to the handoff. |
| `bhf-11` | `staging-protocol` | Mark Resolved (`staging.resolvePacket`) | `api.admin.branchHandoffs.resolve(id, body, key)` | `POST /v1/admin/branch-handoffs/:id/resolve` | `PROPOSED_CORE` | Owner Branch / HQ · Idempotent | Marks `RESOLVED`, records `resolvedAt` for SLA pass/late scoring and decision note. |
| `bhf-12` | `staging-protocol` | Reopen Handoff (`staging.reopenPacket`) | `api.admin.branchHandoffs.reopen(id, body)` | `POST /v1/admin/branch-handoffs/:id/reopen` | `PROPOSED_CORE` | Origin / Owner Branch / HQ | Reopens a resolved handoff back into active review with mandatory reason. |
| `bhf-13` | `staging-protocol` | Close Handoff Cycle (`staging.closePacket`) | `api.admin.branchHandoffs.close(id, body)` | `POST /v1/admin/branch-handoffs/:id/close` | `PROPOSED_CORE` | Origin / Owner Branch / HQ | Acknowledges resolution and archives the cycle as `CLOSED`. |

#### SLA Acceleration Contract (`POST /v1/admin/branch-handoffs/:id/accelerate`)

```json
{
  "note": "Settlement cut-off approaching; customer waiting at branch counter."
}
```
Response updates `priority` (`NORMAL → HIGH` or `HIGH → URGENT`), sets `isEscalated: true`, tightens `slaDueAt` to `min(existingDueAt, now + newSlaHours)` (preserving past-due timestamps when already breached), and appends a `PRIORITY_ACCELERATED` timeline entry with actor, role, branch, and timestamp.

---

## 4. Recommended Backend Implementation Order

1. **P0:** Remove `superAdminOverride` financial bypasses in `Orbi Core`, align transaction RBAC roles, harden serialized audit chaining.
2. **P1:** Implement `/v1/admin/controls/*` (Global Emergency Lock), `/v1/auth/step-up/{challenge,verify}`, `/v1/admin/compliance/*`, and `/v1/admin/branches/*` (enforcing required `country`, `region`, `name`, dual home/servicing branch attribution, and HQ Super Admin approval gating).
3. **P2:** Implement `/v1/admin/branch-handoffs/*` (Branch Handoffs & Escalations with server-authoritative SLA timers and `PRIORITY_ACCELERATED` audit logging) plus remaining `/v1/admin/accounting/*`, `/v1/admin/analytics/*`, `/v1/admin/platform-wealth/*`, `/v1/admin/offline-gateway/*`, `/v1/admin/security/*`, and granular ops namespaces.
