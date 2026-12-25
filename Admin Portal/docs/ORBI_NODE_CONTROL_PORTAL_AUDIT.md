# ORBI Node Control Portal Audit

This portal is the operational control plane for ORBI Financial OS. The frontend must expose every backend-driven workflow through safe, permission-aware UI. Backend remains source of truth for validation, balances, settlement, routing, fees, risk, and audit.

## Existing Control Surfaces

- Authentication and first Super Admin bootstrap.
- Staff and HR employee creation with role assignment.
- Command dashboard and platform health.
- Users and account support profile.
- Wallet and ledger list.
- Money movement transaction list, ledger drilldown, holds, audit verification, and reversal actions.
- Provider routing and provider configuration visibility.
- Fees and FX configuration.
- Risk, compliance, audit logs, and compliance node heatmap.
- Backend Configuration Studio with guided forms, live JSON, preview, and commit.
- IT/Ops infrastructure health.
- Shared Case Desk for support tickets, transaction disputes, KYC follow-up, merchant/agent issues, and staff notes.
- Autopilot Resolution Center for stale transaction detection, reconciliation runs, case creation, and safe reversal override.
- Gateway Operations for providers, orders, settlements, disputes, refunds, and scheduler health.
- Wealth Operations for goals, bill reserves, shared pots, shared budgets, and allocation rules.

## Required Full Platform Controls

- User administration: search, profile review, KYC/document review, account freeze/restore, session/device controls, support history, service access review, communication history.
- Wallet administration: wallet lookup, lock/unlock, freeze/unfreeze, debit/credit only through controlled system workflows, transaction hold by reason, wallet forensic history, ledger entries, balance reconciliation.
- Transaction governance: preview/quote visibility, hold, audit verification, approval, reversal, failure reason review, source/target validation, idempotency and trace display.
- Merchant operations: merchant registry, account onboarding, settlement settings, merchant wallets, merchant customers, merchant payments, service access state, transaction history.
- Agent operations: agent registry, float wallets, cash deposit/withdraw workflows, agent commissions, customer registration, service access state, agent transaction history.
- Provider/rails operations: provider readiness, operation mapping, webhook config, routing coverage, callback failures, provider anomalies.
- Gateway operations: gateway providers, orders, settlements, refunds, disputes, scheduler health, webhook visibility.
- Fees/FX: platform fee configs, FX rates, conversion fee, commission configs, fee readiness validation.
- Wealth/shared finance: goals, bill reserves, shared pots, shared budgets, allocation rules, approvals, contribution/withdrawal/spend investigation.
- Risk/compliance: AML alerts, provider anomalies, geolocation risk density, impossible-travel flags, account restrictions, audit hash/signature view.
- Support/messaging: tickets, staff messages, template preview, approved sends, system SMS, customer-care notes.
- Infrastructure/Ops: AWS primary, Google fallback, Gateway backend, deployment visibility, runtime warnings, Redis/database/RPC state.

## Implementation Slices

1. Service Actors Control: merchant and agent management dashboards with wallets, customers, transactions, commissions, and onboarding actions.
2. Wallet Governance: selected wallet detail, lock/unlock actions, create wallet flow, owner filtering, and ledger/transaction linkage.
3. User Governance: account freeze/restore, device trust, document/KYC review, support ticket creation, service access review.
4. Gateway Operations: orders, settlements, refunds, disputes, provider health, scheduler health.
5. Wealth Operations: goals, bill reserves, shared pots, shared budgets, approvals, allocation rules.
6. Admin Mutation Safety: every dangerous action must request reason, show actor/target/consequence, use backend call, and display audit trace/result.

## Current Implementation Notes

- Transaction screen now surfaces escrow/pending, failed, reversed, and stale >48h transaction counts near the ledger queue.
- Selected transaction detail links directly to the Case Desk and Autopilot queue.
- Autopilot queue derives stuck transactions from backend transaction state and requires backend reversal permission before resolution.
- Case Desk uses backend support-ticket APIs so phone support, KYC, finance, HR, audit, and admin teams can work from one auditable case object.
