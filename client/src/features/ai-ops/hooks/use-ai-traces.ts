"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { useSocket } from "@/hooks/use-socket";
import { AITracePayload } from "@/types/socket";
import {
  aiOpsReducer,
  computeTraceStats,
  createInitialAIOpsState,
} from "../lib/trace-utils";

interface TelemetryTracesResponse {
  success: boolean;
  data: {
    traces: AITracePayload[];
  };
}

export function useAITraces(workspaceId: string) {
  const { socket, connected } = useSocket();
  const [state, dispatch] = useReducer(
    aiOpsReducer,
    workspaceId,
    createInitialAIOpsState
  );

  const activeWorkspaceRef = useRef(workspaceId);
  const requestSeqRef = useRef(0);

  const fetchTraces = useCallback(
    async (isRefresh: boolean = false) => {
      const targetWorkspaceId = workspaceId;
      if (!targetWorkspaceId) {
        return;
      }

      const seq = ++requestSeqRef.current;
      dispatch({
        type: "FETCH_START",
        workspaceId: targetWorkspaceId,
        isRefresh,
      });

      try {
        const res = await apiFetch<TelemetryTracesResponse>(
          `/workspaces/${targetWorkspaceId}/telemetry/traces?limit=30`
        );

        if (
          activeWorkspaceRef.current !== targetWorkspaceId ||
          requestSeqRef.current !== seq
        ) {
          return;
        }

        const fetched = Array.isArray(res?.data?.traces) ? res.data.traces : [];
        dispatch({
          type: "FETCH_SUCCESS",
          workspaceId: targetWorkspaceId,
          traces: fetched,
          syncedAt: new Date().toISOString(),
        });
      } catch (err: any) {
        if (
          activeWorkspaceRef.current !== targetWorkspaceId ||
          requestSeqRef.current !== seq
        ) {
          return;
        }
        dispatch({
          type: "FETCH_ERROR",
          workspaceId: targetWorkspaceId,
          error:
            err?.message || "Unable to load AI execution telemetry traces.",
        });
      }
    },
    [workspaceId]
  );

  // Reset immediately on workspace change and fetch scoped traces
  useEffect(() => {
    activeWorkspaceRef.current = workspaceId;
    requestSeqRef.current += 1;
    dispatch({ type: "WORKSPACE_CHANGED", workspaceId });

    if (workspaceId) {
      void fetchTraces(false);
    }
  }, [workspaceId, fetchTraces]);

  // Subscribe to workspace-scoped Socket.io ai:trace stream & resync on reconnect.
  // Note: Room join/leave lifecycle is managed by useTasks; this hook only listens
  // to avoid emitting leave:workspace prematurely if unmounted independently.
  useEffect(() => {
    if (!socket || !workspaceId) return;

    const handleAITrace = (payload: AITracePayload) => {
      if (!payload || payload.workspaceId !== activeWorkspaceRef.current) {
        return;
      }
      dispatch({
        type: "LIVE_TRACE",
        workspaceId: activeWorkspaceRef.current,
        trace: payload,
      });
    };

    const handleReconnect = () => {
      if (activeWorkspaceRef.current === workspaceId) {
        void fetchTraces(true);
      }
    };

    socket.on("ai:trace", handleAITrace);
    socket.on("connect", handleReconnect);

    return () => {
      socket.off("ai:trace", handleAITrace);
      socket.off("connect", handleReconnect);
    };
  }, [socket, workspaceId, fetchTraces]);

  const stats = useMemo(
    () => computeTraceStats(state.traces),
    [state.traces]
  );

  return {
    traces: state.traces,
    loading: state.loading,
    refreshing: state.refreshing,
    error: state.error,
    lastSyncedAt: state.lastSyncedAt,
    connected,
    stats,
    refresh: () => fetchTraces(true),
  };
}
