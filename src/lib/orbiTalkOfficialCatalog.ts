/**
 * Official ORBI Talk Gateway Template Catalog (synced from Orbi Core)
 * Source: Orbi Core/backend/templates/orbi_talk_gateway_templates.json
 *
 * Naming contract:
 * - JSON import / catalog storage uses "name" (e.g. "OTP_Message").
 * - Dispatch POST /api/send-template uses "templateName" (e.g. "OTP_Message").
 *
 * All 100 official templates across sms, email, push, and whatsapp (en / sw).
 */
import type { OrbiTalkTemplate } from "../types";

export interface OfficialPolicyEntry {
  templateName: string;
  event: string;
  audience: "Customer" | "Merchant" | "Agent" | "Employee" | "Admin";
  messageType: "transactional" | "promotional";
  defaultChannels: Array<"sms" | "email" | "push" | "whatsapp">;
  requiredVars: string[];
  notes: string;
}

export const OFFICIAL_ORBI_TALK_POLICY: OfficialPolicyEntry[] = [
  { templateName: "OTP_Message", event: "Auth OTP & step-up verification", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "whatsapp"], requiredVars: ["otp", "refId", "deviceName"], notes: "Expires in 5 minutes; androidHash optional for auto-read." },
  { templateName: "Welcome_Message", event: "Customer onboarding completion", audience: "Customer", messageType: "promotional", defaultChannels: ["sms"], requiredVars: ["name"], notes: "Sent once KYC onboarding finishes." },
  { templateName: "Security_Alert_Message", event: "Security anomaly or account advisory", audience: "Customer", messageType: "transactional", defaultChannels: ["sms"], requiredVars: ["subject", "body", "refId"], notes: "Default fallback for category=security." },
  { templateName: "New_Device_Alert", event: "Login from unrecognized device", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["deviceName", "refId"], notes: "Triggered on fingerprint mismatch." },
  { templateName: "Transfer_Sent", event: "Outbound P2P / bank transfer posted", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["senderName", "recipientName", "amount", "currency", "timestamp", "refId"], notes: "Sender confirmation receipt." },
  { templateName: "Transfer_Received", event: "Inbound transfer credited", audience: "Customer", messageType: "transactional", defaultChannels: ["sms"], requiredVars: ["senderName", "recipientName", "amount", "currency", "timestamp", "refId"], notes: "Recipient credit confirmation." },
  { templateName: "Escrow_Created", event: "PaySafe escrow hold created", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "whatsapp"], requiredVars: ["amount", "currency", "refId"], notes: "Funds locked pending delivery." },
  { templateName: "Escrow_Request_Received", event: "Inbound escrow payment request", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email"], requiredVars: ["amount", "currency", "refId"], notes: "Notifies counterparty of escrow request." },
  { templateName: "Escrow_Released", event: "PaySafe escrow released", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "whatsapp"], requiredVars: ["amount", "currency", "refId"], notes: "Operating account payout confirmation." },
  { templateName: "Escrow_Refunded", event: "PaySafe escrow refunded", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email"], requiredVars: ["amount", "currency", "refId"], notes: "Reversal confirmation back to payer." },
  { templateName: "Salary_Received", event: "Payroll salary credited", audience: "Employee", messageType: "transactional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["employeeName", "month", "amount", "currency", "timestamp", "refId"], notes: "Issued on settled payroll batch." },
  { templateName: "Treasury_Withdrawal_Request", event: "Treasury withdrawal approval", audience: "Admin", messageType: "transactional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["employeeName", "amount", "currency", "reason"], notes: "Notifies HQ approvers for dual control." },
  { templateName: "Merchant_Service_Update", event: "Merchant-side payment lifecycle", audience: "Merchant", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "amount", "currency", "status", "refId"], notes: "Strictly separate from customer-side copy." },
  { templateName: "Merchant_Customer_Payment_Update", event: "Customer-side merchant payment", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "amount", "currency", "status", "refId"], notes: "Paired with Merchant_Service_Update." },
  { templateName: "Agent_Cash_Update", event: "Agent-side cash-in/out lifecycle", audience: "Agent", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "direction", "amount", "currency", "status", "refId"], notes: "Strictly separate from customer-side copy." },
  { templateName: "Agent_Customer_Cash_Update", event: "Customer-side agent cash update", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "direction", "amount", "currency", "status", "refId"], notes: "Paired with Agent_Cash_Update." },
  { templateName: "Agent_Commission_Paid", event: "Agent commission payout settled", audience: "Agent", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "amount", "currency", "refId"], notes: "Commission credit notification." },
  { templateName: "Service_Customer_Registered", event: "Merchant/agent customer registration", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "customerName", "refId"], notes: "Onboarding confirmation via partner." },
  { templateName: "Service_Access_Approved", event: "Merchant/agent access approved", audience: "Merchant", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["actorLabel", "refId"], notes: "Triggered on service access approval." },
  { templateName: "Shared_Pot_Contribution_Confirmed", event: "Shared-pot contribution confirmed", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["amount", "potName", "currency", "refId"], notes: "Sent to contributing member." },
  { templateName: "Shared_Pot_Contribution_Posted", event: "Shared-pot contribution posted", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "email", "push"], requiredVars: ["contributorName", "amount", "potName", "currency", "refId"], notes: "Sent to pot group members." },
  { templateName: "LOW_BALANCE", event: "Account balance below threshold", audience: "Customer", messageType: "transactional", defaultChannels: ["push"], requiredVars: ["name", "threshold"], notes: "Mobile push delivered via Firebase Admin in Core." },
  { templateName: "Promo_Message", event: "Promotional outreach & campaigns", audience: "Customer", messageType: "promotional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["body"], notes: "Default fallback for category=promo." },
  { templateName: "Transactional_Message", event: "Generic official notice", audience: "Customer", messageType: "transactional", defaultChannels: ["sms", "whatsapp"], requiredVars: ["body", "refId"], notes: "Default fallback for category=info/update." }
];

export const OFFICIAL_ORBI_TALK_TEMPLATES: OrbiTalkTemplate[] = [
  {
    "id": "OTK-017",
    "name": "Agent_Cash_Update",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Agent cash transaction status",
    "body": "Hello, here is the update for the agent cash transaction.\n\nReference: {{refId}}\nAgent: {{actorLabel}}\nType: {{direction}}\nAmount: {{currency}} {{amount}}\nStatus: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "direction",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-006",
    "name": "Agent_Cash_Update",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Muamala wa wakala umerekodiwa",
    "body": "Hapa kuna taarifa mpya ya muamala wa wakala.\n\nKumbukumbu: {{refId}}\nWakala: {{actorLabel}}\nAina ya Muamala: {{direction}}\nKiasi: {{currency}} {{amount}}\nHali: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "direction",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-037",
    "name": "Agent_Cash_Update",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Agent cash transaction update",
    "body": "Transaction {{direction}} is {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "direction",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-008",
    "name": "Agent_Cash_Update",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Muamala wa wakala",
    "body": "Muamala wa {{direction}} uko {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "direction",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-003",
    "name": "Agent_Cash_Update",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Ref {{refId}}. {{direction}} of {{currency}} {{amount}} is {{status}} by {{actorLabel}}.",
    "variables": [
      "refId",
      "direction",
      "currency",
      "amount",
      "status",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-041",
    "name": "Agent_Cash_Update",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Kumb {{refId}}. Muamala wa {{direction}} uko {{status}} kwa {{currency}} {{amount}} kupitia {{actorLabel}}.",
    "variables": [
      "refId",
      "direction",
      "status",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent-side cash-in/out lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-071",
    "name": "Agent_Commission_Paid",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Your commission payout is ready",
    "body": "Hello, your commission payout has been successfully processed.\n\nReference: {{refId}}\nAgent: {{actorLabel}}\nAmount: {{currency}} {{amount}}\n\nThank you for partnering with ORBI. This payout is securely logged.",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-032",
    "name": "Agent_Commission_Paid",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa ya malipo ya kamisheni ya wakala",
    "body": "Habari, malipo yako ya kamisheni yamekamilika.\n\nKumbukumbu: {{refId}}\nWakala: {{actorLabel}}\nKiasi: {{currency}} {{amount}}\n\nAsante kwa kufanya kazi na ORBI. Malipo haya yamesajiliwa kwenye mfumo.",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-055",
    "name": "Agent_Commission_Paid",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Agent commission paid",
    "body": "Good news, your commission of {{currency}} {{amount}} has been paid.",
    "variables": [
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-031",
    "name": "Agent_Commission_Paid",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Kamisheni imelipwa",
    "body": "Hongera, kamisheni yako ya {{currency}} {{amount}} imelipwa.",
    "variables": [
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-028",
    "name": "Agent_Commission_Paid",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Ref {{refId}}. Commission of {{currency}} {{amount}} has been paid to {{actorLabel}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-073",
    "name": "Agent_Commission_Paid",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Kumb {{refId}}. Kamisheni ya {{currency}} {{amount}} imelipwa kikamilifu kwa {{actorLabel}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Agent commission payout settled",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-056",
    "name": "Agent_Customer_Cash_Update",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Customer cash transaction status",
    "body": "Hello, here is the update on the customer's cash transaction.\n\nReference: {{refId}}\nAgent: {{actorLabel}}\nType: {{direction}}\nAmount: {{currency}} {{amount}}\nStatus: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "direction",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-069",
    "name": "Agent_Customer_Cash_Update",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa mpya ya muamala wa mteja",
    "body": "Hapa kuna muhtasari wa muamala wa fedha wa mteja wako.\n\nKumbukumbu: {{refId}}\nWakala: {{actorLabel}}\nAina: {{direction}}\nKiasi: {{currency}} {{amount}}\nHali: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "direction",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-040",
    "name": "Agent_Customer_Cash_Update",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Customer cash transaction update",
    "body": "Customer {{direction}} is {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "direction",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-074",
    "name": "Agent_Customer_Cash_Update",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Muamala wa mteja",
    "body": "Muamala wa mteja wa {{direction}} uko {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "direction",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-020",
    "name": "Agent_Customer_Cash_Update",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Ref {{refId}}. Customer {{direction}} is {{status}} for {{currency}} {{amount}} at {{actorLabel}}.",
    "variables": [
      "refId",
      "direction",
      "status",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-046",
    "name": "Agent_Customer_Cash_Update",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Agent: Kumb {{refId}}. Muamala wa mteja wa {{direction}} uko {{status}} kwa {{currency}} {{amount}} pale {{actorLabel}}.",
    "variables": [
      "refId",
      "direction",
      "status",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side agent cash update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-079",
    "name": "Escrow_Created",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "PaySafe created",
    "body": "Hello {{senderName}},\n\nYour PaySafe has been created successfully.\n\nReference: {{refId}}\nReceiver: {{recipientName}}\nAmount: {{currency}} {{amount}}\n\nMoney is safe until you confirm release.",
    "variables": [
      "senderName",
      "refId",
      "recipientName",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow hold created",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-080",
    "name": "Escrow_Created",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "PaySafe imeundwa",
    "body": "Habari {{senderName}},\n\nPaySafe yako imeundwa kwa mafanikio.\n\nKumbukumbu: {{refId}}\nMpokeaji: {{recipientName}}\nKiasi: {{currency}} {{amount}}\n\nFedha ziko salama hadi uthibitishe release.",
    "variables": [
      "senderName",
      "refId",
      "recipientName",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow hold created",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-029",
    "name": "Escrow_Created",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Ref {{refId}}. {{currency}} {{amount}} is now securely held in escrow for {{recipientName}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow hold created",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-081",
    "name": "Escrow_Created",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Kumb {{refId}}. Umeunda PaySafe ya {{currency}} {{amount}} kwa {{recipientName}}. Fedha ziko salama hadi uthibitishe release.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow hold created",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-052",
    "name": "Escrow_Created",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe Escrow Created 🔒\n\nRef: {{refId}}\nAmount: {{currency}} {{amount}}\nRecipient: {{recipientName}}\n\nYour funds are held safely until all release conditions are met.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow hold created",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-085",
    "name": "Escrow_Refunded",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "ORBI PaySafe refund completed",
    "body": "Hello,\n\nPaySafe refund has been completed.\n\nReference: {{refId}}\nAmount: {{currency}} {{amount}}\n\nThe PaySafe hold is now closed.",
    "variables": [
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow refunded to payer",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-086",
    "name": "Escrow_Refunded",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Refund ya ORBI PaySafe imekamilika",
    "body": "Habari,\n\nRefund ya PaySafe imekamilika.\n\nKumbukumbu: {{refId}}\nKiasi: {{currency}} {{amount}}\n\nHold ya PaySafe imefungwa.",
    "variables": [
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow refunded to payer",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-087",
    "name": "Escrow_Refunded",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Ref {{refId}}. Refund of {{currency}} {{amount}} is complete. The PaySafe hold is closed.",
    "variables": [
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow refunded to payer",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-088",
    "name": "Escrow_Refunded",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Kumb {{refId}}. Refund ya {{currency}} {{amount}} imekamilika. Hold ya PaySafe imefungwa.",
    "variables": [
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow refunded to payer",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-082",
    "name": "Escrow_Released",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "PaySafe release requested",
    "body": "Hello {{recipientName}},\n\nPaySafe release has been requested.\n\nReference: {{refId}}\nAmount: {{currency}} {{amount}}\n\nPlease review and accept if everything is correct.",
    "variables": [
      "recipientName",
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow released to recipient",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-083",
    "name": "Escrow_Released",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Release ya PaySafe imeombwa",
    "body": "Habari {{recipientName}},\n\nRelease ya PaySafe imeombwa.\n\nKumbukumbu: {{refId}}\nKiasi: {{currency}} {{amount}}\n\nTafadhali pitia na ukubali kama kila kitu kiko sawa.",
    "variables": [
      "recipientName",
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "PaySafe escrow released to recipient",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-035",
    "name": "Escrow_Released",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Ref {{refId}}. The escrow payment of {{currency}} {{amount}} has been released to {{recipientName}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow released to recipient",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-084",
    "name": "Escrow_Released",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Kumb {{refId}}. Release ya {{currency}} {{amount}} imeombwa kwa {{recipientName}}. Tafadhali pitia na ukubali.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow released to recipient",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-015",
    "name": "Escrow_Released",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe Escrow Released 🔓\n\nRef: {{refId}}\nAmount: {{currency}} {{amount}}\nRecipient: {{recipientName}}\n\nThe escrow funds have been safely released to the recipient.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "PaySafe escrow released to recipient",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-075",
    "name": "Escrow_Request_Received",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "PaySafe request received",
    "body": "Hello {{recipientName}},\n\n{{senderName}} created a PaySafe request for you.\n\nReference: {{refId}}\nAmount: {{currency}} {{amount}}\n\nMoney is held safely by ORBI until release is confirmed.",
    "variables": [
      "recipientName",
      "senderName",
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Inbound escrow payment request",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-076",
    "name": "Escrow_Request_Received",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Ombi la PaySafe limepokelewa",
    "body": "Habari {{recipientName}},\n\n{{senderName}} ametengeneza ombi la PaySafe kwa ajili yako.\n\nKumbukumbu: {{refId}}\nKiasi: {{currency}} {{amount}}\n\nFedha zimeshikiliwa salama na ORBI hadi release ithibitishwe.",
    "variables": [
      "recipientName",
      "senderName",
      "refId",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Inbound escrow payment request",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-077",
    "name": "Escrow_Request_Received",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Ref {{refId}}. {{senderName}} created {{currency}} {{amount}} PaySafe for you. Funds are safe until release is confirmed.",
    "variables": [
      "refId",
      "senderName",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Inbound escrow payment request",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-078",
    "name": "Escrow_Request_Received",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI PaySafe: Kumb {{refId}}. {{senderName}} ameunda PaySafe ya {{currency}} {{amount}} kwa ajili yako. Fedha ziko salama hadi release ithibitishwe.",
    "variables": [
      "refId",
      "senderName",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Inbound escrow payment request",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-033",
    "name": "LOW_BALANCE",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Low balance alert",
    "body": "Your balance is running low and is now below {{threshold}}.",
    "variables": [
      "threshold"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Account balance below threshold (Push)",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-053",
    "name": "LOW_BALANCE",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Salio lako linaisha",
    "body": "Salio lako limepungua na liko chini ya {{threshold}}.",
    "variables": [
      "threshold"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Account balance below threshold (Push)",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-009",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Update on customer payment",
    "body": "Here is an update on your customer's payment.\n\nReference: {{refId}}\nMerchant: {{actorLabel}}\nAmount: {{currency}} {{amount}}\nStatus: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-034",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa mpya ya malipo ya mteja",
    "body": "Hapa kuna taarifa mpya kuhusu malipo ya mteja wako.\n\nKumbukumbu: {{refId}}\nMfanyabiashara: {{actorLabel}}\nKiasi: {{currency}} {{amount}}\nHali ya Malipo: {{status}}",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-042",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Customer payment update",
    "body": "Customer payment is {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-019",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa ya malipo ya mteja",
    "body": "Malipo ya mteja yako {{status}}: {{currency}} {{amount}}.",
    "variables": [
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-044",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Merchant: Ref {{refId}}. Customer payment is {{status}} for {{currency}} {{amount}} at {{actorLabel}}.",
    "variables": [
      "refId",
      "status",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-026",
    "name": "Merchant_Customer_Payment_Update",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Merchant: Kumb {{refId}}. Malipo ya mteja yako {{status}} kwa {{currency}} {{amount}} kwenda kwa {{actorLabel}}.",
    "variables": [
      "refId",
      "status",
      "currency",
      "amount",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer-side merchant payment update",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-011",
    "name": "Merchant_Service_Update",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Merchant service status update",
    "body": "Hello, here is the latest update regarding your merchant service.\n\nReference: {{refId}}\nMerchant: {{actorLabel}}\nAmount: {{currency}} {{amount}}\nStatus: {{status}}\n\nThis transaction was securely processed by ORBI.",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-002",
    "name": "Merchant_Service_Update",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa muhimu kuhusu huduma yako ya biashara",
    "body": "Habari, hii hapa taarifa ya huduma yako ya biashara.\n\nKumbukumbu: {{refId}}\nMfanyabiashara: {{actorLabel}}\nKiasi: {{currency}} {{amount}}\nHali: {{status}}\n\nTaarifa hii imethibitishwa na ORBI.",
    "variables": [
      "refId",
      "actorLabel",
      "currency",
      "amount",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-054",
    "name": "Merchant_Service_Update",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Merchant service update",
    "body": "Service update for {{actorLabel}} is now {{status}}.",
    "variables": [
      "actorLabel",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-039",
    "name": "Merchant_Service_Update",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Taarifa ya huduma ya mfanyabiashara",
    "body": "Huduma ya {{actorLabel}} ipo {{status}}.",
    "variables": [
      "actorLabel",
      "status"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-068",
    "name": "Merchant_Service_Update",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Merchant: Ref {{refId}}. {{actorLabel}} service status is {{status}} for {{currency}} {{amount}}.",
    "variables": [
      "refId",
      "actorLabel",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-043",
    "name": "Merchant_Service_Update",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Merchant: Kumb {{refId}}. Huduma ya {{actorLabel}} iko {{status}} kwa {{currency}} {{amount}}.",
    "variables": [
      "refId",
      "actorLabel",
      "status",
      "currency",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant-side payment lifecycle",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-012",
    "name": "New_Device_Alert",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Security: New login detected from {{deviceName}}. Ref {{refId}}. If this wasn't you, please secure your account immediately.",
    "variables": [
      "deviceName",
      "refId"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Login from unrecognized device",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-067",
    "name": "New_Device_Alert",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Security Notice ⚠️\n\nRef: {{refId}}\nA new sign-in was detected on your account from {{deviceName}}.\n\nIf this wasn't you, please protect your account immediately.",
    "variables": [
      "refId",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Login from unrecognized device",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-048",
    "name": "OTP_Message",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Your ORBI verification code",
    "body": "Hello {{name}},\n\nPlease use {{otp}} to verify your device {{deviceName}}. This code will expire shortly. Remember, ORBI staff will never ask for this code.\n\nIf you didn't request this, please reach out to ORBI Support immediately.",
    "variables": [
      "name",
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Security <security@orbifinancial.com>",
    "replyTo": "security@orbifinancial.com",
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-021",
    "name": "OTP_Message",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Msimbo wako wa siri wa ORBI",
    "body": "Habari {{name}},\n\nTafadhali tumia msimbo huu {{otp}} kuthibitisha kifaa chako cha {{deviceName}}. Msimbo huu unaisha muda hivi punde. Kumbuka: Wafanyakazi wa ORBI HAWAWEZI kukuomba msimbo huu.\n\nKama hukufanya ombi hili, wasiliana na timu yetu ya usaidizi mara moja.",
    "variables": [
      "name",
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Security <security@orbifinancial.com>",
    "replyTo": "security@orbifinancial.com",
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-064",
    "name": "OTP_Message",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: {{otp}} is your verification code for {{deviceName}}. It will expire soon. Do not share it.",
    "variables": [
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-061",
    "name": "OTP_Message",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: {{otp}} ni msimbo wako wa uthibitisho wa kifaa cha {{deviceName}}. Utaisha muda hivi punde, usimpe mtu yeyote.",
    "variables": [
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-057",
    "name": "OTP_Message",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Verification\n\nCode: {{otp}}\nDevice: {{deviceName}}\n\nFor security reasons, do not share this code with anyone.",
    "variables": [
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-038",
    "name": "OTP_Message",
    "channel": "whatsapp",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "Uthibitisho wa ORBI\n\nMsimbo wako: {{otp}}\nKifaa: {{deviceName}}\n\nUsimpe mtu yeyote msimbo huu kwa sababu za kiusalama.",
    "variables": [
      "otp",
      "deviceName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Auth OTP & step-up verification",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-062",
    "name": "Promo_Message",
    "channel": "sms",
    "language": "en",
    "messageType": "promotional",
    "subject": "",
    "body": "ORBI: {{body}}",
    "variables": [
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Promotional outreach & campaigns",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-070",
    "name": "Promo_Message",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI News & Updates 📢\n\n{{body}}",
    "variables": [
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Promotional outreach & campaigns",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-024",
    "name": "Salary_Received",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Payroll: Ref {{refId}}. {{employeeName}} received {{month}} salary of {{currency}} {{amount}} on {{timestamp}}.",
    "variables": [
      "refId",
      "employeeName",
      "month",
      "currency",
      "amount",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payroll salary credited",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-010",
    "name": "Salary_Received",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Payroll Update 🎉\n\nRef: {{refId}}\nEmployee: {{employeeName}}\nMonth: {{month}}\nAmount: {{currency}} {{amount}}\nDate/Time: {{timestamp}}",
    "variables": [
      "refId",
      "employeeName",
      "month",
      "currency",
      "amount",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payroll salary credited",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-047",
    "name": "Security_Alert_Message",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Security: {{subject}}. Ref {{refId}}. {{body}}",
    "variables": [
      "subject",
      "refId",
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Security anomaly or account advisory",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-005",
    "name": "Security_Alert_Message",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Usalama: {{subject}}. Kumb {{refId}}. {{body}}",
    "variables": [
      "subject",
      "refId",
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Security anomaly or account advisory",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-016",
    "name": "Service_Access_Approved",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Your service access request has been approved!",
    "body": "Great news! Your service access request has been approved.\n\nReference: {{refId}}\nActor: {{actorLabel}}\n\nYour requested ORBI service is now active and ready for use.",
    "variables": [
      "refId",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-007",
    "name": "Service_Access_Approved",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Ombi lako la huduma limekubaliwa!",
    "body": "Habari, ufikiaji wa huduma uliyoomba umepitishwa.\n\nKumbukumbu: {{refId}}\nMhusika: {{actorLabel}}\n\nHuduma yako ya ORBI sasa ipo tayari na unaweza kuanza kuitumia.",
    "variables": [
      "refId",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-045",
    "name": "Service_Access_Approved",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Service access approved",
    "body": "Service access for {{actorLabel}} is now active.",
    "variables": [
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-022",
    "name": "Service_Access_Approved",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Ruhusa ya huduma",
    "body": "Ufikiaji wa huduma kwa {{actorLabel}} umepitishwa kwa mafanikio.",
    "variables": [
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-023",
    "name": "Service_Access_Approved",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Ref {{refId}}. Service access for {{actorLabel}} has been successfully approved.",
    "variables": [
      "refId",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-030",
    "name": "Service_Access_Approved",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Kumb {{refId}}. Ruhusa ya huduma kwa {{actorLabel}} imethibitishwa.",
    "variables": [
      "refId",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent access approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-049",
    "name": "Service_Customer_Registered",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Customer registration successful",
    "body": "The customer registration has been completed successfully.\n\nReference: {{refId}}\nCustomer: {{customerName}}\nRegistered by: {{actorLabel}}\n\nThe record is now securely stored in ORBI.",
    "variables": [
      "refId",
      "customerName",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-025",
    "name": "Service_Customer_Registered",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Usajili wa mteja umekamilika kikamilifu",
    "body": "Usajili wa mteja umekamilika kwa mafanikio.\n\nKumbukumbu: {{refId}}\nMteja: {{customerName}}\nAmesajiliwa na: {{actorLabel}}\n\nSasa taarifa za mteja zinapatikana kwenye mfumo wa ORBI.",
    "variables": [
      "refId",
      "customerName",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-051",
    "name": "Service_Customer_Registered",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Customer registration completed",
    "body": "{{customerName}} has been successfully registered.",
    "variables": [
      "customerName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-027",
    "name": "Service_Customer_Registered",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Usajili wa mteja",
    "body": "{{customerName}} amesajiliwa kwa mafanikio kwenye mfumo.",
    "variables": [
      "customerName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-060",
    "name": "Service_Customer_Registered",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Ref {{refId}}. {{customerName}} was successfully registered by {{actorLabel}}.",
    "variables": [
      "refId",
      "customerName",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-001",
    "name": "Service_Customer_Registered",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Kumb {{refId}}. {{customerName}} amesajiliwa kikamilifu na {{actorLabel}}.",
    "variables": [
      "refId",
      "customerName",
      "actorLabel"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Merchant/agent customer registration",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-097",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "Fungu contribution received",
    "body": "Hello,\n\nYour Fungu contribution has been recorded.\n\nReference: {{refId}}\nFungu: {{potName}}\nAmount: {{amount}}\n\nThank you for keeping your group contribution up to date.",
    "variables": [
      "refId",
      "potName",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-098",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Mchango wa Fungu umepokelewa",
    "body": "Habari,\n\nMchango wako wa Fungu umerekodiwa.\n\nKumbukumbu: {{refId}}\nFungu: {{potName}}\nKiasi: {{amount}}\n\nAsante kwa kuendeleza mchango wa kikundi chako.",
    "variables": [
      "refId",
      "potName",
      "amount"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-093",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "Fungu contribution received",
    "body": "Your contribution of {{amount}} to the {{potName}} Fungu has been recorded.",
    "variables": [
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-094",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Mchango wa Fungu umepokelewa",
    "body": "Mchango wako wa {{amount}} kwenye Fungu la {{potName}} umerekodiwa.",
    "variables": [
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-089",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Fungu: Ref {{refId}}. Your contribution of {{amount}} to the {{potName}} Fungu has been recorded.",
    "variables": [
      "refId",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-090",
    "name": "Shared_Pot_Contribution_Confirmed",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Fungu: Kumb {{refId}}. Mchango wako wa {{amount}} kwenye Fungu la {{potName}} umerekodiwa.",
    "variables": [
      "refId",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Payer shared-pot contribution confirmed",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-099",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "email",
    "language": "en",
    "messageType": "transactional",
    "subject": "New Fungu contribution",
    "body": "Hello,\n\n{{contributorName}} contributed {{amount}} to the {{potName}} Fungu.\n\nReference: {{refId}}\nCurrent status is available in your ORBI app.",
    "variables": [
      "contributorName",
      "amount",
      "potName",
      "refId"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-100",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "email",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Mchango mpya wa Fungu",
    "body": "Habari,\n\n{{contributorName}} amechangia {{amount}} kwenye Fungu la {{potName}}.\n\nKumbukumbu: {{refId}}\nTaarifa kamili zinapatikana kwenye app ya ORBI.",
    "variables": [
      "contributorName",
      "amount",
      "potName",
      "refId"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "fromEmail": "ORBI Support <support@orbifinancial.com>",
    "replyTo": "support@orbifinancial.com",
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-095",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "push",
    "language": "en",
    "messageType": "transactional",
    "subject": "New Fungu contribution",
    "body": "{{contributorName}} contributed {{amount}} to the {{potName}} Fungu.",
    "variables": [
      "contributorName",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-096",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "push",
    "language": "sw",
    "messageType": "transactional",
    "subject": "Mchango mpya wa Fungu",
    "body": "{{contributorName}} amechangia {{amount}} kwenye Fungu la {{potName}}.",
    "variables": [
      "contributorName",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-091",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Fungu: Ref {{refId}}. {{contributorName}} contributed {{amount}} to the {{potName}} Fungu.",
    "variables": [
      "refId",
      "contributorName",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-092",
    "name": "Shared_Pot_Contribution_Posted",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Fungu: Kumb {{refId}}. {{contributorName}} amechangia {{amount}} kwenye Fungu la {{potName}}.",
    "variables": [
      "refId",
      "contributorName",
      "amount",
      "potName"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Pot members contribution posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-036",
    "name": "Transactional_Message",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Ref {{refId}}. {{body}}",
    "variables": [
      "refId",
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "General official transactional notice",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-072",
    "name": "Transactional_Message",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Transaction Alert 🔔\n\nRef: {{refId}}\n{{body}}",
    "variables": [
      "refId",
      "body"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "General official transactional notice",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-004",
    "name": "Transfer_Received",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Ref {{refId}}. You have received {{currency}} {{amount}} from {{senderName}} on {{timestamp}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "senderName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Inbound transfer credited",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-063",
    "name": "Transfer_Received",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Kumb {{refId}}. Umepokea {{currency}} {{amount}} kutoka kwa {{senderName}} tarehe {{timestamp}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "senderName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Inbound transfer credited",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-014",
    "name": "Transfer_Sent",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Ref {{refId}}. You have successfully sent {{currency}} {{amount}} to {{recipientName}} on {{timestamp}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Outbound P2P / bank transfer posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-018",
    "name": "Transfer_Sent",
    "channel": "sms",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI: Kumb {{refId}}. Umetuma kwa mafanikio {{currency}} {{amount}} kwenda kwa {{recipientName}} tarehe {{timestamp}}.",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Outbound P2P / bank transfer posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-065",
    "name": "Transfer_Sent",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Transfer Sent 💸\n\nRef: {{refId}}\nAmount: {{currency}} {{amount}}\nTo: {{recipientName}}\nTime: {{timestamp}}",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Outbound P2P / bank transfer posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-058",
    "name": "Transfer_Sent",
    "channel": "whatsapp",
    "language": "sw",
    "messageType": "transactional",
    "subject": "",
    "body": "Muamala wa ORBI Umetumwa 💸\n\nKumb: {{refId}}\nKiasi: {{currency}} {{amount}}\nKwenda kwa: {{recipientName}}\nMuda: {{timestamp}}",
    "variables": [
      "refId",
      "currency",
      "amount",
      "recipientName",
      "timestamp"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Outbound P2P / bank transfer posted",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-013",
    "name": "Treasury_Withdrawal_Request",
    "channel": "sms",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Treasury: {{employeeName}} has requested a withdrawal of {{currency}} {{amount}} for {{reason}}.",
    "variables": [
      "employeeName",
      "currency",
      "amount",
      "reason"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Treasury withdrawal pending approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-059",
    "name": "Treasury_Withdrawal_Request",
    "channel": "whatsapp",
    "language": "en",
    "messageType": "transactional",
    "subject": "",
    "body": "ORBI Treasury Request 📋\n\nEmployee: {{employeeName}}\nAmount: {{currency}} {{amount}}\nReason: {{reason}}\n\nPlease review and approve if all details are correct.",
    "variables": [
      "employeeName",
      "currency",
      "amount",
      "reason"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Treasury withdrawal pending approval",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-050",
    "name": "Welcome_Message",
    "channel": "sms",
    "language": "en",
    "messageType": "promotional",
    "subject": "",
    "body": "ORBI: Welcome, {{name}}! Your secure financial account is now ready for action.",
    "variables": [
      "name"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer onboarding completion",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  },
  {
    "id": "OTK-066",
    "name": "Welcome_Message",
    "channel": "sms",
    "language": "sw",
    "messageType": "promotional",
    "subject": "",
    "body": "ORBI: Karibu sana {{name}}! Akaunti yako salama ya kifedha ipo tayari kutumika sasa.",
    "variables": [
      "name"
    ],
    "origin": "OFFICIAL_CORE",
    "active": true,
    "automatedEvent": "Customer onboarding completion",
    "updatedAt": "2026-12-20T09:00:00Z",
    "updatedBy": "ORBI Talk Gateway Sync"
  }
];
