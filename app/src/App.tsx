import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  BarChart3,
  CheckSquare,
  FileText,
  Info,
  Layers,
  Menu,
  RefreshCw,
  Shield,
  ClipboardCheck,
  X,
} from "lucide-react";
import type {
  AgentDetail,
  AuditResponse,
  BatchesResponse,
  BatchValidationResponse,
  GatesResponse,
  HealthStatus,
  LlmScript,
  NavSection,
} from "./types.ts";
import { AgentsView } from "./components/views/AgentsView.tsx";
import { ScriptsView } from "./components/views/ScriptsView.tsx";
import { BatchesView } from "./components/views/BatchesView.tsx";
import { ValidatorView } from "./components/views/ValidatorView.tsx";
import { AuditView } from "./components/views/AuditView.tsx";
import { GatesView } from "./components/views/GatesView.tsx";

import { BellviewView } from "./components/views/BellviewView.tsx";

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: typeof Bot;
}> = [
  { id: "bellview", label: "Sales Performance", icon: BarChart3 },
  { id: "agents", label: "Agents", icon: Bot },
  { id: "scripts", label: "Scripts", icon: FileText },
  { id: "batches", label: "Staged Batches", icon: Layers },
  { id: "validator", label: "Validator Results", icon: CheckSquare },
  { id: "audit", label: "Post-Call Audit", icon: ClipboardCheck },
  { id: "gates", label: "Gates & Kill Switch", icon: Shield },
];

async function fetchJson<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || `Request failed with status ${res.status}`);
  }
  return data;
}

export default function App() {
  const [activeView, setActiveView] = useState<NavSection>("agents");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );

  const openSidebarBtnRef = useRef<HTMLButtonElement | null>(null);
  const closeSidebarBtnRef = useRef<HTMLButtonElement | null>(null);

  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [agentsLoading, setAgentsLoading] = useState(true);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentsSource, setAgentsSource] = useState<"retell" | "synthetic" | null>(null);
  const [agents, setAgents] = useState<AgentDetail[]>([]);
  const [llms, setLlms] = useState<Record<string, LlmScript>>({});
  const [selectedAgentId, setSelectedAgentId] = useState("");

  const [batchesLoading, setBatchesLoading] = useState(true);
  const [batchesError, setBatchesError] = useState<string | null>(null);
  const [batchesData, setBatchesData] = useState<BatchesResponse | null>(null);
  const [selectedBatchId, setSelectedBatchId] = useState("");
  const selectedBatchIdRef = useRef("");

  const [validationLoading, setValidationLoading] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [validationData, setValidationData] = useState<BatchValidationResponse | null>(null);
  const validationAbortRef = useRef<AbortController | null>(null);
  const validationReqIdRef = useRef(0);

  const [auditLoading, setAuditLoading] = useState(true);
  const [auditError, setAuditError] = useState<string | null>(null);
  const [auditData, setAuditData] = useState<AuditResponse | null>(null);

  const [gatesLoading, setGatesLoading] = useState(true);
  const [gatesError, setGatesError] = useState<string | null>(null);
  const [gatesData, setGatesData] = useState<GatesResponse | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const onChange = () => {
      setIsDesktop(mq.matches);
      if (mq.matches) setMobileMenuOpen(false);
    };
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (!isDesktop && mobileMenuOpen) {
      closeSidebarBtnRef.current?.focus();
    }
  }, [isDesktop, mobileMenuOpen]);

  useEffect(() => {
    if (isDesktop || !mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileMenuOpen(false);
        openSidebarBtnRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isDesktop, mobileMenuOpen]);

  useEffect(() => {
    return () => {
      validationAbortRef.current?.abort();
    };
  }, []);

  const closeMobileMenu = () => {
    setMobileMenuOpen(false);
    openSidebarBtnRef.current?.focus();
  };

  const loadHealth = useCallback(async () => {
    try {
      const data = await fetchJson<HealthStatus>("/api/health");
      setHealth(data);
    } catch {
      // View-level fetches surface detailed errors cleanly.
    }
  }, []);

  const loadAgentsAndScripts = useCallback(async () => {
    setAgentsLoading(true);
    setAgentsError(null);
    try {
      const data = await fetchJson<{
        source: "retell" | "synthetic";
        agents: AgentDetail[];
        llms: Record<string, LlmScript>;
      }>("/api/agents-with-scripts");
      setAgentsSource(data.source);
      setAgents(data.agents);
      setLlms(data.llms);
      setSelectedAgentId((prev) =>
        prev && data.agents.some((a) => a.id === prev) ? prev : data.agents[0]?.id ?? "",
      );
    } catch (e) {
      setAgentsError((e as Error).message);
    } finally {
      setAgentsLoading(false);
    }
  }, []);

  const loadValidation = useCallback(async (batchId: string) => {
    validationAbortRef.current?.abort();
    if (!batchId) {
      validationAbortRef.current = null;
      setValidationData(null);
      setValidationError(null);
      setValidationLoading(false);
      return;
    }

    const controller = new AbortController();
    validationAbortRef.current = controller;
    const reqId = ++validationReqIdRef.current;

    setValidationLoading(true);
    setValidationError(null);
    setValidationData((prev) => (prev?.batchId === batchId ? prev : null));

    try {
      const data = await fetchJson<BatchValidationResponse>(
        `/api/batches/${encodeURIComponent(batchId)}/validate`,
        controller.signal,
      );
      if (
        controller.signal.aborted ||
        reqId !== validationReqIdRef.current ||
        selectedBatchIdRef.current !== batchId ||
        data.batchId !== selectedBatchIdRef.current
      ) {
        return;
      }
      setValidationData(data);
    } catch (e) {
      if ((e as Error).name === "AbortError") return;
      if (
        controller.signal.aborted ||
        reqId !== validationReqIdRef.current ||
        selectedBatchIdRef.current !== batchId
      ) {
        return;
      }
      setValidationError((e as Error).message);
      setValidationData(null);
    } finally {
      if (
        !controller.signal.aborted &&
        reqId === validationReqIdRef.current &&
        selectedBatchIdRef.current === batchId
      ) {
        setValidationLoading(false);
      }
    }
  }, []);

  const loadBatches = useCallback(async () => {
    setBatchesLoading(true);
    setBatchesError(null);
    try {
      const data = await fetchJson<BatchesResponse>("/api/batches");
      setBatchesData(data);
      const current = selectedBatchIdRef.current;
      const nextBatchId =
        current && data.batches.some((b) => b.id === current)
          ? current
          : data.batches[0]?.id ?? "";
      selectedBatchIdRef.current = nextBatchId;
      setSelectedBatchId(nextBatchId);
      if (nextBatchId) {
        await loadValidation(nextBatchId);
      } else {
        setValidationData(null);
      }
    } catch (e) {
      setBatchesError((e as Error).message);
    } finally {
      setBatchesLoading(false);
    }
  }, [loadValidation]);

  const loadAudit = useCallback(async () => {
    setAuditLoading(true);
    setAuditError(null);
    try {
      const data = await fetchJson<AuditResponse>("/api/audit");
      setAuditData(data);
    } catch (e) {
      setAuditError((e as Error).message);
    } finally {
      setAuditLoading(false);
    }
  }, []);

  const loadGates = useCallback(async () => {
    setGatesLoading(true);
    setGatesError(null);
    try {
      const data = await fetchJson<GatesResponse>("/api/gates");
      setGatesData(data);
    } catch (e) {
      setGatesError((e as Error).message);
    } finally {
      setGatesLoading(false);
    }
  }, []);

  const refreshAll = useCallback(() => {
    void loadHealth();
    void loadAgentsAndScripts();
    void loadBatches();
    void loadAudit();
    void loadGates();
  }, [loadAgentsAndScripts, loadAudit, loadBatches, loadGates, loadHealth]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  const handleSelectBatch = (batchId: string) => {
    selectedBatchIdRef.current = batchId;
    setSelectedBatchId(batchId);
    void loadValidation(batchId);
  };

  const handleNavigate = (section: NavSection) => {
    setActiveView(section);
    setMobileMenuOpen(false);
  };

  const activeNav = NAV_ITEMS.find((item) => item.id === activeView) ?? NAV_ITEMS[0];
  const isRefreshing =
    agentsLoading || batchesLoading || validationLoading || auditLoading || gatesLoading;

  const syntheticSources: string[] = [];
  if (health?.retell === "synthetic" || agentsSource === "synthetic") {
    syntheticSources.push("Retell agents & scripts");
  }
  if (batchesData?.source === "synthetic" || validationData?.source === "synthetic") {
    syntheticSources.push("staged batches");
  }
  if (auditData?.source === "synthetic") {
    syntheticSources.push("post-call audit");
  }
  if (gatesData?.source === "synthetic" || gatesData?.killSwitch.source === "synthetic") {
    syntheticSources.push("launch gates");
  }
  const usingSynthetic = syntheticSources.length > 0;
  const sidebarInert = !isDesktop && !mobileMenuOpen;

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/30 z-30 lg:hidden"
          onClick={closeMobileMenu}
          aria-hidden="true"
        />
      )}

      <aside
        aria-label="Console navigation"
        aria-hidden={sidebarInert || undefined}
        inert={sidebarInert || undefined}
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="h-14 px-5 border-b border-slate-200 flex items-center justify-between gap-3 shrink-0">
          <span className="text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Voice Ops Console
          </span>
          <button
            ref={closeSidebarBtnRef}
            type="button"
            onClick={closeMobileMenu}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                aria-current={active ? "page" : undefined}
                className={`w-full flex items-center gap-3 px-3 py-2 text-sm rounded-md transition-colors text-left whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 cursor-pointer ${
                  active
                    ? "bg-slate-900 text-white font-medium"
                    : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 leading-relaxed">
          Read-only console. Dispatch, approvals, and kill-switch actions run only in the owner terminal.
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 px-4 sm:px-6 bg-white border-b border-slate-200 flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              ref={openSidebarBtnRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileMenuOpen}
              className="lg:hidden p-1.5 text-slate-600 hover:text-slate-900 border border-slate-200 rounded-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 cursor-pointer"
            >
              <Menu className="w-4 h-4" aria-hidden="true" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 hidden sm:inline">Console</span>
              <span className="text-slate-400 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNav.label}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={refreshAll}
            disabled={isRefreshing}
            className="inline-flex items-center gap-2 px-3.5 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </header>

        {usingSynthetic && (
          <div
            role="status"
            className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex items-start sm:items-center gap-2.5 text-xs text-amber-900"
          >
            <Info className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
            <p>
              <span className="font-semibold">Synthetic demo fixtures active:</span>{" "}
              the server is serving invented demo data for {syntheticSources.join(", ")} (no live Retell read key or local staged voice data configured).
            </p>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">
          {activeView === "bellview" && <BellviewView />}

          {activeView === "agents" && (
            <AgentsView
              loading={agentsLoading}
              error={agentsError}
              agents={agents}
              source={agentsSource}
              onRetry={() => void loadAgentsAndScripts()}
              onInspectScript={(agentId) => {
                setSelectedAgentId(agentId);
                setActiveView("scripts");
              }}
            />
          )}

          {activeView === "scripts" && (
            <ScriptsView
              loading={agentsLoading}
              error={agentsError}
              agents={agents}
              llms={llms}
              selectedAgentId={selectedAgentId}
              onSelectAgent={setSelectedAgentId}
              onRetry={() => void loadAgentsAndScripts()}
            />
          )}

          {activeView === "batches" && (
            <BatchesView
              loading={batchesLoading}
              error={batchesError}
              batches={batchesData?.batches ?? []}
              source={batchesData?.source ?? null}
              onRetry={() => void loadBatches()}
              onInspectValidation={(batchId) => {
                handleSelectBatch(batchId);
                setActiveView("validator");
              }}
            />
          )}

          {activeView === "validator" && (
            <ValidatorView
              loading={batchesLoading || validationLoading}
              error={batchesError ?? validationError}
              batches={batchesData?.batches ?? []}
              selectedBatchId={selectedBatchId}
              validation={validationData}
              onSelectBatch={handleSelectBatch}
              onRetry={() =>
                selectedBatchId ? void loadValidation(selectedBatchId) : void loadBatches()
              }
            />
          )}

          {activeView === "audit" && (
            <AuditView
              loading={auditLoading}
              error={auditError}
              audit={auditData}
              onRetry={() => void loadAudit()}
            />
          )}

          {activeView === "gates" && (
            <GatesView
              loading={gatesLoading}
              error={gatesError}
              gates={gatesData}
              onRetry={() => void loadGates()}
            />
          )}
        </main>
      </div>
    </div>
  );
}
