import {
  AIExecutionOutcome,
  AIOperationType,
  AITracePayload,
} from "@/types/socket";

export const MAX_VISIBLE_TRACES = 50;

export interface AIOpsState {
  workspaceId: string;
  traces: AITracePayload[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  lastSyncedAt: string | null;
}

export type AIOpsAction =
  | { type: "WORKSPACE_CHANGED"; workspaceId: string }
  | { type: "FETCH_START"; workspaceId: string; isRefresh?: boolean }
  | {
      type: "FETCH_SUCCESS";
      workspaceId: string;
      traces: AITracePayload[];
      syncedAt: string;
    }
  | { type: "FETCH_ERROR"; workspaceId: string; error: string }
  | { type: "LIVE_TRACE"; workspaceId: string; trace: AITracePayload };

export function createInitialAIOpsState(workspaceId: string): AIOpsState {
  return {
    workspaceId,
    traces: [],
    loading: Boolean(workspaceId),
    refreshing: false,
    error: null,
    lastSyncedAt: null,
  };
}

export function mergeWorkspaceTraces(
  existing: AITracePayload[],
  incoming: AITracePayload[],
  workspaceId: string,
  maxCount: number = MAX_VISIBLE_TRACES
): AITracePayload[] {
  if (!workspaceId) return [];
  const byKey = new Map<string, AITracePayload>();

  for (const item of existing) {
    if (item && item.workspaceId === workspaceId) {
      byKey.set(item.id || item.traceId, item);
    }
  }
  for (const item of incoming) {
    if (item && item.workspaceId === workspaceId) {
      byKey.set(item.id || item.traceId, item);
    }
  }

  return Array.from(byKey.values())
    .sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    )
    .slice(0, maxCount);
}

export function aiOpsReducer(
  state: AIOpsState,
  action: AIOpsAction
): AIOpsState {
  switch (action.type) {
    case "WORKSPACE_CHANGED":
      return createInitialAIOpsState(action.workspaceId);

    case "FETCH_START": {
      if (action.workspaceId !== state.workspaceId) return state;
      const hasExisting = state.traces.length > 0;
      return {
        ...state,
        loading: !hasExisting && !action.isRefresh,
        refreshing: hasExisting || Boolean(action.isRefresh),
        error: null,
      };
    }

    case "FETCH_SUCCESS": {
      if (action.workspaceId !== state.workspaceId) return state;
      return {
        ...state,
        traces: mergeWorkspaceTraces(
          state.traces,
          action.traces,
          action.workspaceId
        ),
        loading: false,
        refreshing: false,
        error: null,
        lastSyncedAt: action.syncedAt,
      };
    }

    case "FETCH_ERROR": {
      if (action.workspaceId !== state.workspaceId) return state;
      return {
        ...state,
        loading: false,
        refreshing: false,
        error: action.error,
      };
    }

    case "LIVE_TRACE": {
      if (
        !action.trace ||
        action.workspaceId !== state.workspaceId ||
        action.trace.workspaceId !== state.workspaceId
      ) {
        return state;
      }
      return {
        ...state,
        traces: mergeWorkspaceTraces(
          state.traces,
          [action.trace],
          state.workspaceId
        ),
      };
    }

    default:
      return state;
  }
}

export function formatOperationLabel(operation: AIOperationType): string {
  switch (operation) {
    case "smart_capture":
      return "Smart Capture";
    case "decompose":
      return "Decomposition";
    case "embedding":
      return "Embedding";
    case "duplicate_check":
      return "Duplicate Detection";
    default:
      return operation;
  }
}

export function formatOutcomeLabel(outcome: AIExecutionOutcome): string {
  switch (outcome) {
    case "SUCCESS":
      return "Success";
    case "FALLBACK":
      return "Fallback";
    case "UNAVAILABLE":
      return "Unavailable";
    case "ERROR":
      return "Error";
    case "ABORTED":
      return "Aborted";
    default:
      return outcome;
  }
}

export function formatLatency(latencyMs: number): string {
  if (!Number.isFinite(latencyMs) || latencyMs < 0) return "0 ms";
  if (latencyMs >= 1000) {
    return `${(latencyMs / 1000).toFixed(2)} s`;
  }
  return `${Math.round(latencyMs)} ms`;
}

export function computeTraceStats(traces: AITracePayload[]): {
  total: number;
  fallbackCount: number;
  avgLatencyMs: number;
} {
  if (traces.length === 0) {
    return { total: 0, fallbackCount: 0, avgLatencyMs: 0 };
  }
  let fallbackCount = 0;
  let latencySum = 0;
  for (const t of traces) {
    if (t.fallbackUsed || t.outcome === "FALLBACK") {
      fallbackCount++;
    }
    latencySum += t.latencyMs || 0;
  }
  return {
    total: traces.length,
    fallbackCount,
    avgLatencyMs: Math.round(latencySum / traces.length),
  };
}
