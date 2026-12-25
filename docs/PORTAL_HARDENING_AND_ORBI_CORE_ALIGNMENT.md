# Portal Hardening Changes & Orbi Core Alignment Report

Date: 2026-12-24  
Scope: Root Control Portal (`/src/**`) compared against `Orbi Core` (`/Orbi Core/**`) and Portal BFF (`/server/portal-bff.ts`).  
Constraint: **Read-only inspection of `Orbi Core`.** No backend files were modified, and no seed or mock data was added to `Orbi Core`.

---

## 1. Summary of Changes Made in the Control Portal (`/src/**`)

### 1.1 RBAC & PaySafe (`INTERNAL_TRANSFER`) Masking
- **File**: `src/lib/rbac.ts`, `src/lib/securityControls.ts`, `src/components/ui/RouteFlowCell.tsx`
- Expanded `INTERNAL_VAULT_VIEW_ROLES` to align with enterprise banking/transaction-handling roles (`SUPER_ADMIN`, `ADMIN`, `AUDIT`, `ACCOUNTANT`, `CUSTOMER_CARE`, `RISK_OFFICER`, `FRAUD`, `IT`).
- Added redaction helpers (`redactWalletForRole`, `redactTransactionForRole`, `isPaySafeIdentifier`) so `HUMAN_RESOURCE` and `MARKETING` see `PSF-••••` and zeroed restricted balances unless granted `ledger.read` or `transaction.view`.
- Added Customer Care 30-minute Just-In-Time (JIT) ticket-scoped PaySafe unlock (`isTicketRequiredForInternalVault`, `getActiveTicketGrant`, `grantTicketAccess`) logged as `PAYSAFE_TICKET_ACCESS_GRANTED`.
- Added dedicated compliance/MLRO helpers: `SAR_ACCESS_ROLES = ['SUPER_ADMIN', 'RISK_OFFICER', 'AUDIT', 'FRAUD']`, `canViewSarCases`, and `canFileOrDismissSar` (`AUDIT` is read-only).
- Added `DATA_EXPORT_ROLES` / `canExportData` and `RAW_PII_DEFAULT_ROLES` / `canViewRawPiiByDefault`.

### 1.2 Accounting, GL, Idempotency & Audit-Chain Invariants
- **Files**: `src/types.ts`, `src/lib/bankingStore.ts`
- Added optional `currency?: string` on `JournalLine`, `actorUserId?: string` on `CheckerSignature`, `requestedById?: string` on `ApprovalItem`, and `auditChainAnchor?: string` on `BankingState`.
- Replaced `Math.random()` reference generation on audited/financial IDs with `makeRef(prefix)` using `crypto.randomUUID()`.
- Upgraded `appendAudit` from 250 to **500 retained entries** and preserved `auditChainAnchor` (evicted oldest hash) so the FNV-1a chain stays contiguous across trims.
- Hardened `postJournalEntry`:
  - Rejects unbalanced entries (`|DR - CR| > 0.005` or `total <= 0`).
  - Rejects negative line values (`NEGATIVE_JOURNAL_LINE`).
  - Rejects mixed-currency lines (`MIXED_CURRENCY_REJECTED`).
  - Rejects backdated entries older than 30 days unless staged for approval (`CLOSED_PERIOD_LOCKED`).
  - Rejects duplicate active references (`DUPLICATE_JOURNAL_REFERENCE`).
- Hardened `adjustUserWallet` and `resolveApproval` (`WALLET_CREDIT` execution path):
  - **Removed silent `Math.max(0, ...)` clamping** — throws `INSUFFICIENT_FUNDS` when `availableBalance < amount`.
  - Validates positive finite amounts and optional `idempotencyKey` uniqueness against `portalTransactions`.
  - Posts balanced double-entry offsetting GL journals (`1010 Safeguarding Cash` ↔ `2010 Customer Wallet Liability Pool` / `2020 Merchant Settlement Payables`) via `applyLinesToGl`.

### 1.3 Dual-Control & Single-Operator Bypass Elimination
- **Files**: `src/lib/bankingStore.ts`, `src/lib/securityControls.ts`, `src/components/ApprovalsView.tsx`, `src/components/TreasuryAccountsView.tsx`, `src/components/AccountingView.tsx`, `src/components/OpsRunbooksView.tsx`
- Added `NON_BYPASSABLE_FINANCIAL_CATEGORIES` (`WALLET_CREDIT`, `TREASURY_WITHDRAW`, `TREASURY_REFUND`, `JOURNAL_REVERSAL`, `FINANCIAL_EXCEPTION`, `AUTOSWEEP`) in `resolveApproval` so `superAdminOverride` is blocked and audited as `FINANCIAL_OVERRIDE_BLOCKED`.
- Upgraded maker-vs-checker and duplicate-signer enforcement to compare immutable user IDs (`requestedById` / `actorUserId`) with normalized-name fallback.
- Enforced tiered dual control (`evaluateDualControl`):
  - Tier 1 (`≤ $2,500` USD eq.): single-operator allowed only with step-up MFA and direct-access grant.
  - Tier 2 (`$2,500–$25,000` USD eq.): 2 distinct checkers mandatory.
  - Tier 3 (`> $25,000` USD eq. or forced sensitive actions): 3 distinct checkers mandatory.
- Removed blanket single-operator bypasses in:
  - `ApprovalsView.tsx` (removed override button; enforces `isMaker` / `hasAlreadySigned` via `session.user.id`; requires step-up MFA).
  - `TreasuryAccountsView.tsx` (requires step-up MFA + tiered dual control; `PAYOUT` and `REFUND` force dual control; `ExportButton` gated by `canExportData`).
  - `AccountingView.tsx` (journal reversals require step-up MFA, period-lock check, and tiered dual control).
  - `OpsRunbooksView.tsx` (removed `Direct Execute` button and bypass; `PRODUCTION` runbooks require `APPROVED` status + step-up MFA).

### 1.4 Enterprise Compliance Workflows & Anti-Tipping-Off
- **Files**: `src/lib/complianceStore.ts`, `src/components/ComplianceWorkflowsPanel.tsx`, `src/components/RiskView.tsx`
- Added SAR/STR case management, Sanctions/PEP screening snapshots (with snapshot hashes), and GDPR/retention requests (Art. 15/16/17 + statutory holds).
- **Anti-tipping-off hardening**:
  - `SAR_STR` tab and `Escalate to SAR` button restricted via `canViewSarCases` / `canFileOrDismissSar`.
  - `linkedSarId` hidden in Sanctions UI and CSV exports for non-MLRO roles.
  - General `auditEvents` summaries for SAR/STR actions contain no customer names, typologies, amounts, or narratives (`"Confidential regulatory filing event recorded (details restricted to MLRO queue)."`).
  - GDPR legal-hold notes and error messages use neutral wording (`"Erasure deferred: statutory retention hold active."`) without referencing `SAR-XXXX` or AML filings.
- **MLRO Segregation of Duties**: Maker ≠ checker (using `createdById` with name fallback) enforced on both **`FILED`** and **`DISMISSED`** (releasing a legal hold also requires a second checker).
- Switched compliance IDs (`SAR-`/`STR-`/`SAN-`/`DPR-`) to `crypto.randomUUID()`-backed `makeComplianceRef`.

### 1.5 Global CSV Export Guard, PII Masking & Canonical FX
- **Files**: `src/components/ui/Primitives.tsx`, `src/components/ui/PiiRevealField.tsx`, `src/components/UsersView.tsx`, `src/components/UserDetailPanel.tsx`, `src/lib/securityControls.ts`
- Added `setGlobalCsvContext` / `getGlobalCsvContext` so **all `downloadCsv` calls** automatically enforce `canExportData`, attach operator/role watermark rows, and log `DATA_EXPORTED` or `DATA_EXPORT_BLOCKED`.
- Updated `ExportButton` to auto-disable and show a lock icon when `getGlobalCsvContext()?.allowed === false`.
- Added `PiiRevealField` (masked by default for non-privileged roles, audited `PII_REVEALED`, auto-remasks after 30s) across `UsersView` (cards and table) and `UserDetailPanel` (email, phone, and `maskIban` on wallet references).
- Masked email/phone columns inside `UsersView` CSV export when `!canViewRawPiiByDefault`.
- Consolidated duplicated `FX_TO_USD` maps into canonical `convertToUsd(amount, currency)` in `src/lib/securityControls.ts`.

### 1.6 Action-Bound Step-Up MFA & Idle-Session Timeout
- **Files**: `src/lib/securityControls.ts`, `src/lib/auth.tsx`
- Scoped `requestStepUpAuth` cache keys to `actor::actionLabel::targetId` (5-minute window, no global wildcard bypass) and added `clearStepUpCache()` on logout/timeout.
- Added a **15-minute idle-session auto-logout** in `src/lib/auth.tsx` listening to `mousemove`, `keydown`, `click`, `scroll`, and `touchstart`, logging `SESSION_IDLE_TIMEOUT`.

---

## 2. Findings From Reading `Orbi Core` & `server/portal-bff.ts` (Read-Only)

### 2.1 What `Orbi Core` Already Does Strongly
- **Server-side cryptographic audit trail** (`Orbi Core/backend/security/audit.ts`):
  - Uses real **SHA-256** hash chaining (`crypto.subtle.digest`) + `Signatures.sign(payload)`.
  - In local Postgres mode (`ORBI_DATA_PROVIDER=local`), serializes writes inside `withOrbiTransaction` using `pg_advisory_xact_lock(hashtext('orbi:audit_trail:chain'))` and monotonic timestamps.
  - Preserves `integrityAnchorHash` when loading the latest 50 rows from `audit_trail`, and runs hourly integrity verification.
  - Note: `Orbi Core/services/security/auditService.ts` writes to the legacy `audit_logs` table (per `Orbi Core/docs/AUDIT_TRAIL_MODEL.md`, `audit_trail` is the authoritative surface).
- **Authoritative financial invariants** (`Orbi Core/backend/ledger/financialInvariants.ts`):
  - Enforces append-only ledger truth, non-negative internal wallet rule (`balance < 0`), idempotency violation detection (`23505` / `APPEND_ALREADY_APPLIED`), concurrency conflict handling (`40001` / `40P01`), and reversal eligibility states.
- **SQL-backed dual-control table** (`Orbi Core/backend/payments/FinancialApprovalService.ts`):
  - Persists requests in `public.financial_dual_control_approvals` with `CHECK (required_approvals >= 2)`, self-approval blocking, duplicate-signer checks, and `assertApprovedForExecution` action/target/amount/currency matching.
- **Envelope encryption & log PII masking**:
  - `Orbi Core/backend/security/DataProtection.ts` encrypts amounts, descriptions, messages, and generic values at rest via `CryptoEnvelope`.
  - `Orbi Core/backend/infrastructure/logger.ts` already includes `maskEmail` and `maskPhone` log redaction.
- **OIDC/Keycloak BFF session handling** (`server/portal-bff.ts`):
  - Uses PKCE + nonce verification, verifies ID token and access token separately via JWKS, binds `azp === clientId`, seals OIDC state cookies with AES-256-GCM, stores sessions in Redis in production, enforces `__Host-` `HttpOnly` `Secure` cookies, CSP headers, and Origin/Fetch-Metadata CSRF checks.
- **Existing AML monitoring** (`Orbi Core/backend/security/RiskComplianceEngine.ts`):
  - Converts amounts to USD via `FXEngine.convertToUSD`, checks high-value (`>$10k`), structuring (`$9k–$10k`), 24h velocity/volume, high-risk jurisdictions, inserts into `aml_alerts`, dispatches operator alerts, and supports configurable auto-freeze.
- **Audit export workflow** (`Orbi Core/src/routes/public/adminOps.ts`):
  - Already exposes idempotency-gated `POST /v1/admin/audit-exports`, reviewer approval (`POST /v1/admin/audit-exports/:id/respond`), and audited downloads (`POST /v1/admin/audit-export-packages/:id/download`).

### 2.2 Critical Gaps & Mismatches Found Between Portal and `Orbi Core`

| Priority | Area | What `Orbi Core` Currently Does | Portal Policy / Target State | Exact File / Line |
|---|---|---|---|---|
| **P0** | **Super Admin Financial Override Bypass** | `FinancialApprovalService.signApproval` allows `superAdminOverride` when `role === 'SUPER_ADMIN'` (unless `allowDirectOverride === false`). `assertApprovedForExecution` accepts any signature with `superAdminOverride && role === 'SUPER_ADMIN'`. | Non-bypassable dual/triple control on all financial categories (no single-operator override). | `Orbi Core/backend/payments/FinancialApprovalService.ts:237–243, 254–278, 370–382` |
| **P0** | **Direct Treasury Override Without Approval ID** | `PlatformOperationalAccountService.verifyDualControlGate` lets `SUPER_ADMIN` execute `fund`, `payout`, and `refund` with **no `approvalId` at all** (`superAdminOverride: true`). | Require approval IDs for Tier 2+ / all payouts & refunds, even for `SUPER_ADMIN`. | `Orbi Core/backend/payments/PlatformOperationalAccountService.ts:229–241` |
| **P0** | **Role Matrix Drift (`TRANSACTION_REVIEW_ROLES` / `TRANSACTION_OVERVIEW_ROLES`)** | `TRANSACTION_OVERVIEW_ROLES` omits `RISK_OFFICER`, `FRAUD`, and `IT`. `TRANSACTION_REVIEW_ROLES` also omits `ACCOUNTANT`, `RISK_OFFICER`, `FRAUD`, and `IT`. | Portal expanded `INTERNAL_VAULT_VIEW_ROLES` to all 8 roles (`SUPER_ADMIN`, `ADMIN`, `AUDIT`, `ACCOUNTANT`, `CUSTOMER_CARE`, `RISK_OFFICER`, `FRAUD`, `IT`). Align backend lists explicitly (least-privilege decision required). | `Orbi Core/src/middleware/auth/roles.ts:38–51` |
| **P1** | **Amount-Tiered Quorum (Tier 3 / 3-Eye)** | `FinancialApprovalService` defaults to `requiredApprovals = 2` flat, regardless of USD value. No Tier 2 (`>$2.5k`) vs Tier 3 (`>$25k`) escalation exists. | Convert via `FXEngine.convertToUSD` and require 3 distinct checkers above `$25,000` USD eq. | `Orbi Core/backend/payments/FinancialApprovalService.ts:61, 189` |
| **P1** | **Missing Backend SAR/STR, Sanctions Snapshot & GDPR Legal-Hold APIs** | `RiskComplianceEngine` handles `aml_alerts` and summary report generation (`generateRegulatoryReport`), but there are no dedicated `/v1/admin` tables/endpoints for SAR/STR case lifecycle (with anti-tipping-off RBAC + SoD on `FILED`/`DISMISSED`), immutable sanctions screening snapshots, or GDPR Art. 15/16/17 + statutory legal-hold deferral. | Persist confidential SAR/STR, sanctions snapshots, and GDPR requests server-side with MLRO-only RBAC and sanitized `audit_trail` summaries. | `Orbi Core/backend/security/RiskComplianceEngine.ts:340–360`, `Orbi Core/src/routes/public/adminOps.ts` |
| **P1** | **No Server-Side Step-Up MFA Verification Gate** | `FinancialApprovalService`, `PlatformOperationalAccountService`, and `/v1/admin/transactions/:id/reverse` do not verify a fresh WebAuthn/TOTP step-up claim (`amr` / `acr` / short-lived step-up token) before executing critical mutations. | Enforce action-bound step-up MFA claim in `Orbi Core` and/or Keycloak/BFF before financial mutations. | `Orbi Core/src/routes/admin/index.ts:385–492`, `server/portal-bff.ts:60–68` |
| **P1** | **Actor ID Normalization & Signing Fault Fallback** | `audit.ts` writes `actor_id: actorId.length > 30 ? actorId : null` (dropping shorter/non-UUID staff IDs) and returns `signing_fault_${Date.now()}` instead of failing closed if signing throws. | Store immutable string/UUID `actor_id` consistently and fail closed (or queue to DLQ + critical alert) on signing faults. | `Orbi Core/backend/security/audit.ts:104–111, 184, 201` |
| **P1** | **Supabase Audit Chain Concurrency** | Local Postgres mode serializes `audit_trail` via `pg_advisory_xact_lock`, whereas the non-local Supabase branch relies only on in-memory `this.lastHash` (unsafe across multiple Core replicas). | Move `audit_trail` hash-chaining into a serialized Postgres RPC / trigger for multi-instance safety. | `Orbi Core/backend/security/audit.ts:194–207` |
| **P1** | **BFF Idle Timeout & `permissions` Hydration** | `server/portal-bff.ts` uses an 8h fixed TTL (`28_800s`) without a sliding 15-minute idle timeout, and returns `permissions: []` in `session.profile`. Also trusts forwarding `x-orbi-user-role` without exposing per-staff `accessGrants`. | Add sliding idle timeout in Redis session store and load authoritative `permissions` / `accessGrants` from `Orbi Core`. | `server/portal-bff.ts:29, 48–50, 67, 80` |
| **P2** | **Server-Side Redaction & Export Enforcement** | `adminOps.ts` returns raw records to authorized roles and does not yet implement field-level PaySafe (`INTERNAL_TRANSFER`) vault masking for non-banking roles, Customer Care JIT ticket verification, or server-side PII reveal/masking endpoints. | Mirror `redactWalletForRole`, `redactTransactionForRole`, and JIT ticket verification on `Orbi Core` responses. | `Orbi Core/src/routes/public/adminOps.ts:814–870` |
| **P2** | **Approval Rejection Maker Check & Shared-Budget / Reversal Backlog** | `FinancialApprovalService.rejectApproval` does not verify `session.sub` authorization scope beyond role. Per `SHARED_FINANCE_AND_PAYSAFE_AUDIT.md`, atomic Shared Budget lifecycle and atomic merchant PaySafe settlement reversal RPC remain open. | Complete those backlog items with balanced ledger legs and dual-control enforcement. | `Orbi Core/backend/payments/FinancialApprovalService.ts:313–348`, `Orbi Core/docs/SHARED_FINANCE_AND_PAYSAFE_AUDIT.md:111–120` |
| **P2** | **Legacy `audit_logs` & `regulatoryService.ts` Fallback** | `Orbi Core/services/security/auditService.ts` still targets legacy `audit_logs`. `Orbi Core/ledger/regulatoryService.ts` has local-storage/default fallback values whereas `Orbi Core/backend/ledger/regulatoryService.ts` correctly fails closed (`REGULATORY_CONFIG_NOT_CONFIGURED`). | Deprecate legacy `auditService.ts` and ensure no production path reads the legacy `regulatoryService.ts` defaults. | `Orbi Core/services/security/auditService.ts`, `Orbi Core/ledger/regulatoryService.ts:24–32, 85–86` |

---

## 3. Recommended Next Steps ("What Next")

Execute in strict risk order **with zero mock/seed data added to `Orbi Core`**:

1. **Wave A — Lock Down `Orbi Core` Financial Overrides (P0)**
   - Remove or gate `superAdminOverride` behind an explicit break-glass incident policy in `FinancialApprovalService.ts` (`signApproval` and `assertApprovedForExecution`) and `PlatformOperationalAccountService.ts` (`verifyDualControlGate`), with tiered quorum using `FXEngine.convertToUSD` (2-eye `> $2,500`, 3-eye `> $25,000`).
   - Add regression tests verifying `SUPER_ADMIN` cannot execute `PAYOUT`, `REFUND`, `WALLET_ADJUSTMENT`, or `JOURNAL_REVERSAL` without independent distinct checker signatures.

2. **Wave B — Align Backend Role Policy & BFF Session Controls (P0/P1)**
   - Confirm and align `TRANSACTION_OVERVIEW_ROLES` and `TRANSACTION_REVIEW_ROLES` in `Orbi Core/src/middleware/auth/roles.ts` with `INTERNAL_VAULT_VIEW_ROLES` (`FRAUD`, `RISK_OFFICER`, `ACCOUNTANT`, `IT` decisions), keeping `AUDIT` strictly read-only.
   - Add sliding 15-minute idle expiration to Redis sessions in `server/portal-bff.ts`, hydrate real `permissions` / `accessGrants` from `Orbi Core`, and verify action-bound Keycloak step-up MFA (`amr`/`acr`) on mutating `/v1/admin/*` routes.

3. **Wave C — Harden Server-Side Audit Trail & Data Redaction (P1)**
   - Fix `audit.ts` to persist all non-empty `actor_id` values (not only `length > 30`), replace silent `signing_fault_` fallback with fail-closed alerting, and move non-local Supabase chain appends into a serialized Postgres RPC.
   - Add server-side PaySafe (`INTERNAL_TRANSFER`) payload redaction, Customer Care ticket-ID validation (JIT 30m window), and audited PII-reveal endpoints.

4. **Wave D — Move Compliance Workflows to Real Persistent Tables in `Orbi Core` (P1/P2)**
   - Add SQL schema migrations (no seed rows) for `sar_str_cases`, `sanctions_screening_snapshots`, and `gdpr_retention_requests` with strict RLS (`service_role` + MLRO-only views), maker ≠ checker SoD on both `FILED` and `DISMISSED`, sanitized `audit_trail` summaries, and a real watchlist screening provider adapter.
   - Wire the portal's Compliance UI directly to those `/v1/admin/*` endpoints via `server/portal-bff.ts` and retire client-side `localStorage` persistence for compliance state.

5. **Wave E — Close Open Ledger Backlog & Deprecate Legacy Files (P2)**
   - Complete the open items in `Orbi Core/docs/SHARED_FINANCE_AND_PAYSAFE_AUDIT.md` (atomic Shared Budget lifecycle and atomic merchant PaySafe settlement reversal RPC) and run CI schema-parity checks between `database/main.sql` and `database/reset_schema.sql`.
   - Retire legacy `Orbi Core/services/security/auditService.ts` and ensure all runtime callers use `Orbi Core/backend/ledger/regulatoryService.ts` (fail-closed) rather than `Orbi Core/ledger/regulatoryService.ts`.
