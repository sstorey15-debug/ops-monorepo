export type NavSection =
  | "agents"
  | "scripts"
  | "batches"
  | "validator"
  | "audit"
  | "gates"
  | "bellview";

export type HealthStatus = {
  ok: boolean;
  retell: "configured" | "synthetic";
};

export type AgentDetail = {
  id: string;
  name: string;
  voice: string;
  version: number;
  published: boolean;
  llmId: string;
  updatedAt: string;
};

export type LlmScript = {
  id: string;
  model: string;
  beginMessage: string;
  generalPrompt: string;
};

export type AgentsWithScriptsResponse = {
  source: "retell" | "synthetic";
  agents: AgentDetail[];
  llms: Record<string, LlmScript>;
  error?: string;
};

export type BatchSummary = {
  id: string;
  rows: number;
};

export type BatchesResponse = {
  source: "voice" | "synthetic";
  batches: BatchSummary[];
  error?: string;
};

export type BatchValidationRow = {
  row: number;
  contact_id: string;
  pass: boolean;
  fails: string[];
  warns: string[];
};

export type BatchValidationResponse = {
  source: "voice" | "synthetic";
  batchId: string;
  stagedAt: string;
  rows: BatchValidationRow[];
  provenance: Array<{ key: string; source: string; ref: string; confirmed: boolean }>;
  floor: string[];
  error?: string;
};

export type AuditFinding = {
  call_id: string;
  at: string | null;
  level: "RED" | "AMBER";
  rule: string;
};

export type AuditResponse = {
  source: "voice" | "synthetic";
  ranAt: string;
  callsChecked: number;
  red: number;
  amber: number;
  optedOutCount: number;
  findings: AuditFinding[];
  error?: string;
};

export type GateItem = {
  id: string;
  stage?: number;
  title?: string;
  required: boolean;
  pass: boolean;
  fails: string[];
};

export type GatesResponse = {
  source: "voice" | "synthetic";
  launch: {
    ready: boolean;
    missing: string[];
    results: GateItem[];
    gatesSha256: string;
  };
  killSwitch: {
    source?: "synthetic";
    on: boolean;
    reason: string | null;
  };
  error?: string;
};

export type BellviewTotals = {
  calls: number;
  live: number;
  unknownLive: number;
  verifiedSales: number;
  liveConversion: number | null;
  grossCents: number | null;
  revenueCents: number | null;
  refundCents: number | null;
  stripeFeeCents: number | null;
  retellCostMicros: number | null;
  contributionMicros: number | null;
  directSubtotalMicros: number | null;
  acquisitionCostMicros: number | null;
};

export type BellviewReport = {
  source: "actual" | "synthetic";
  from: number;
  to: number;
  asOf: number;
  executive: BellviewTotals;
  closers: Array<BellviewTotals & { id: string }>;
  scripts: Array<BellviewTotals & { id: string }>;
  verifiedPayments: number;
  failedPayments: number;
  unattributedSales: number;
  quality: {
    reviewed: number;
    reviewRequired: number;
    criticalFailures: number;
    majorFailures: number;
    disagreementCalls: number;
  };
};
