"use client";

import React, { useState } from "react";
import { DuplicateMatch } from "@/types/task";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";

interface DuplicateWarningBannerProps {
  matches: DuplicateMatch[];
  isChecking?: boolean;
  dismissed: boolean;
  onDismiss: () => void;
}

export function DuplicateWarningBanner({
  matches,
  isChecking = false,
  dismissed,
  onDismiss,
}: DuplicateWarningBannerProps) {
  const [expanded, setExpanded] = useState(false);

  if (dismissed || matches.length === 0) {
    return null;
  }

  const topMatch = matches[0];

  const formatMatchType = (type: DuplicateMatch["matchType"]) => {
    switch (type) {
      case "EXACT_TITLE":
        return "Exact Title";
      case "HYBRID":
        return "Hybrid Match";
      case "SEMANTIC":
        return "Semantic Match";
      case "LEXICAL":
        return "Lexical Match";
      default:
        return type;
    }
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="flowzen-fade-animate rounded-xl border border-amber-500/35 bg-amber-500/10 p-3.5 text-sm text-amber-950 dark:text-amber-100 transition-all"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-semibold text-amber-900 dark:text-amber-300">
                Potential duplicate task detected
              </span>
              <Badge variant="warning" className="text-[10px] px-1.5 py-0">
                {Math.round(topMatch.similarity * 100)}% similar
              </Badge>
              <Badge
                variant="outline"
                className="text-[10px] px-1.5 py-0 border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
              >
                {formatMatchType(topMatch.matchType)}
              </Badge>
            </div>
            <p className="text-xs text-amber-900/90 dark:text-amber-200/90 font-mono truncate max-w-[280px] sm:max-w-[400px]">
              &ldquo;{topMatch.title}&rdquo;
            </p>
          </div>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDismiss}
          className="h-6 w-6 p-0 text-amber-700 hover:bg-amber-500/20 hover:text-amber-950 dark:text-amber-400 dark:hover:text-amber-200 shrink-0"
          title="Dismiss advisory warning"
          aria-label="Dismiss duplicate warning"
        >
          <X className="h-4 w-4" />
          <span className="sr-only">Dismiss</span>
        </Button>
      </div>

      {matches.length > 1 && (
        <div className="mt-2.5 pt-2 border-t border-amber-500/25">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            className="flex items-center gap-1 text-xs font-medium text-amber-800 hover:text-amber-950 dark:text-amber-400 dark:hover:text-amber-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
          >
            {expanded ? (
              <>
                <ChevronUp className="h-3.5 w-3.5" />
                Hide other matches ({matches.length - 1})
              </>
            ) : (
              <>
                <ChevronDown className="h-3.5 w-3.5" />
                Show {matches.length - 1} more similar task{matches.length > 2 ? "s" : ""}
              </>
            )}
          </button>

          {expanded && (
            <div className="mt-2 space-y-1.5 pl-1">
              {matches.slice(1).map((match) => (
                <div
                  key={match.id}
                  className="flex items-center justify-between text-xs bg-amber-500/10 rounded-md px-2.5 py-1.5"
                >
                  <span className="truncate max-w-[230px] sm:max-w-[330px] text-amber-900 dark:text-amber-200/85">
                    &ldquo;{match.title}&rdquo;
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0 ml-2">
                    <span className="text-[10px] font-medium text-amber-800 dark:text-amber-400 tabular-nums">
                      {Math.round(match.similarity * 100)}%
                    </span>
                    <Badge
                      variant="outline"
                      className="text-[9px] px-1.5 py-0 border-amber-500/35 text-amber-800 dark:text-amber-300"
                    >
                      {formatMatchType(match.matchType)}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <p className="mt-2 text-[11px] text-amber-800/90 dark:text-amber-300/80 italic">
        Advisory preview only: you can continue saving or editing this task without restriction.
      </p>
    </div>
  );
}
