"use client";

import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import {
  Activity,
  AlertCircle,
  Clock,
  CopyCheck,
  Cpu,
  Database,
  ListTree,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  WifiOff,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AIOperationType, AITracePayload } from "@/types/socket";
import {
  formatLatency,
  formatOperationLabel,
  formatOutcomeLabel,
} from "../lib/trace-utils";

interface AIOpsDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceName?: string;
  traces: AITracePayload[];
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  connected: boolean;
  stats: {
    total: number;
    fallbackCount: number;
    avgLatencyMs: number;
  };
  onRefresh: () => void;
}

function getOperationIcon(operation: AIOperationType) {
  switch (operation) {
    case "smart_capture":
      return <Sparkles className="h-4 w-4 text-primary shrink-0" />;
    case "decompose":
      return <ListTree className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />;
    case "embedding":
      return <Database className="h-4 w-4 text-indigo-600 dark:text-indigo-400 shrink-0" />;
    case "duplicate_check":
      return <CopyCheck className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />;
    default:
      return <Activity className="h-4 w-4 text-muted-foreground shrink-0" />;
  }
}

function getOutcomeBadgeVariant(
  outcome: AITracePayload["outcome"]
): "success" | "warning" | "destructive" | "outline" {
  switch (outcome) {
    case "SUCCESS":
      return "success";
    case "FALLBACK":
      return "warning";
    case "UNAVAILABLE":
    case "ERROR":
      return "destructive";
    case "ABORTED":
    default:
      return "outline";
  }
}

function formatTraceTime(iso: string): string {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export function AIOpsDrawer({
  open,
  onOpenChange,
  workspaceName,
  traces,
  loading,
  refreshing,
  error,
  connected,
  stats,
  onRefresh,
}: AIOpsDrawerProps) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="flowzen-overlay-animate fixed inset-0 z-50 bg-slate-950/45 dark:bg-black/70 backdrop-blur-[2px]" />
        <DialogPrimitive.Content
          aria-describedby="ai-ops-drawer-description"
          className="flowzen-drawer-animate fixed inset-y-0 right-0 z-50 flex h-full w-full sm:max-w-md md:max-w-lg flex-col border-l border-border bg-card text-foreground shadow-2xl outline-none overflow-x-hidden"
        >
          {/* Header */}
          <div className="flex items-start justify-between gap-3 border-b border-border/80 px-4 py-4 sm:px-5">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 border border-primary/20 text-primary shrink-0">
                  <Activity className="h-4 w-4" />
                </div>
                <DialogPrimitive.Title className="text-base font-semibold tracking-tight">
                  Live AI Ops
                </DialogPrimitive.Title>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                    connected
                      ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                      : "border-amber-500/30 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      connected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
                    }`}
                  />
                  {connected ? "Live" : "Reconnecting"}
                </span>
              </div>
              <DialogPrimitive.Description
                id="ai-ops-drawer-description"
                className="text-xs text-muted-foreground mt-1 truncate"
              >
                Read-only execution telemetry for {workspaceName || "this workspace"}
              </DialogPrimitive.Description>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefresh}
                disabled={loading || refreshing}
                className="h-8 px-2.5 text-xs gap-1.5"
                title="Refresh telemetry traces"
                aria-label="Refresh telemetry traces"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
                />
                <span className="hidden sm:inline">Refresh</span>
              </Button>

              <DialogPrimitive.Close asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                  aria-label="Close AI Ops drawer"
                >
                  <X className="h-4 w-4" />
                </Button>
              </DialogPrimitive.Close>
            </div>
          </div>

          {/* Summary Stats Strip */}
          <div className="grid grid-cols-3 gap-2.5 border-b border-border/80 bg-secondary/45 dark:bg-muted/25 px-4 py-3 sm:px-5">
            <div className="rounded-lg border border-border/80 bg-card px-3 py-2 min-w-0 shadow-xs">
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Traces
              </div>
              <div className="text-sm font-bold tabular-nums text-foreground mt-0.5">
                {stats.total}
              </div>
            </div>
            <div className="rounded-lg border border-border/80 bg-card px-3 py-2 min-w-0 shadow-xs">
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Fallbacks
              </div>
              <div className="text-sm font-bold tabular-nums text-amber-700 dark:text-amber-400 mt-0.5">
                {stats.fallbackCount}
              </div>
            </div>
            <div className="rounded-lg border border-border/80 bg-card px-3 py-2 min-w-0 shadow-xs">
              <div className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Avg Latency
              </div>
              <div className="text-sm font-bold tabular-nums text-foreground mt-0.5">
                {formatLatency(stats.avgLatencyMs)}
              </div>
            </div>
          </div>

          {/* Disconnected / Reconnecting Banner */}
          {!connected && (
            <div
              role="status"
              className="mx-4 mt-3 flex items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-300 sm:mx-5"
            >
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>
                Real-time telemetry stream disconnected. Reconnecting automatically; traces will resync on reconnect.
              </span>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div
              role="alert"
              className="mx-4 mt-3 flex items-center justify-between gap-2 rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive sm:mx-5"
            >
              <div className="flex items-center gap-2 min-w-0">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span className="truncate">{error}</span>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefresh}
                className="h-7 px-2 text-xs shrink-0 border-destructive/40 hover:bg-destructive/15"
              >
                Retry
              </Button>
            </div>
          )}

          {/* Main Content Area */}
          <div className="flex-1 overflow-y-auto px-4 py-3.5 sm:px-5 space-y-2.5 bg-background/40 dark:bg-background/20">
            {loading && traces.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center space-y-3">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                <p className="text-xs text-muted-foreground">
                  Loading workspace AI execution traces...
                </p>
              </div>
            ) : !error && traces.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-14 px-4 text-center space-y-2 bg-card/60">
                <Activity className="h-7 w-7 text-muted-foreground/70" />
                <h3 className="text-sm font-semibold text-foreground">
                  No AI traces recorded yet
                </h3>
                <p className="text-xs text-muted-foreground max-w-xs leading-relaxed">
                  Run Smart Capture, Task Decomposition, or Duplicate Detection in this workspace to observe live execution telemetry.
                </p>
              </div>
            ) : (
              traces.map((trace) => {
                const score =
                  trace.similarityScore ?? trace.confidenceScore ?? null;

                return (
                  <article
                    key={trace.id || trace.traceId}
                    className="rounded-xl border border-border/90 bg-card p-3.5 space-y-2 shadow-xs transition-all duration-150 hover:border-primary/35 hover:shadow-sm"
                  >
                    {/* Top row: Operation + Outcome + Fallback */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        {getOperationIcon(trace.operationType)}
                        <span className="text-sm font-semibold text-foreground truncate">
                          {formatOperationLabel(trace.operationType)}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap justify-end shrink-0">
                        {trace.fallbackUsed && (
                          <Badge
                            variant="warning"
                            className="text-[10px] px-1.5 py-0 gap-1"
                          >
                            <ShieldAlert className="h-3 w-3" />
                            Fallback
                          </Badge>
                        )}
                        <Badge
                          variant={getOutcomeBadgeVariant(trace.outcome)}
                          className="text-[10px] px-1.5 py-0"
                        >
                          {formatOutcomeLabel(trace.outcome)}
                        </Badge>
                      </div>
                    </div>

                    {/* Middle row: Provider/Model + Prompt Version */}
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-mono text-[11px] text-foreground/90 min-w-0 truncate max-w-full">
                        <Cpu className="h-3 w-3 text-muted-foreground shrink-0" />
                        <span className="truncate">
                          {trace.provider} · {trace.modelUsed}
                        </span>
                      </span>
                      <span className="text-[11px] font-mono text-muted-foreground truncate">
                        {trace.promptVersion}
                      </span>
                    </div>

                    {/* Bottom row: Metrics + Timestamp */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60 text-[11px] text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-2 tabular-nums">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Clock className="h-3 w-3 shrink-0" />
                          {formatLatency(trace.latencyMs)}
                        </span>

                        {trace.totalTokens > 0 && (
                          <span className="rounded-md bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-secondary-foreground">
                            {trace.totalTokens} tokens
                          </span>
                        )}

                        {score !== null && (
                          <span className="rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                            {Math.round(score * 100)}% score
                          </span>
                        )}

                        {trace.errorCategory && (
                          <span className="rounded-md bg-secondary/80 border border-border px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                            {trace.errorCategory}
                          </span>
                        )}
                      </div>

                      <time
                        dateTime={trace.createdAt}
                        title={trace.createdAt}
                        className="tabular-nums text-[11px] text-muted-foreground shrink-0"
                      >
                        {formatTraceTime(trace.createdAt)}
                      </time>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
