"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { apiFetch } from "@/lib/api";
import { DuplicateCheckResponse, DuplicateMatch } from "@/types/task";

export interface UseDuplicateDetectionProps {
  workspaceId?: string;
  title: string;
  description?: string;
  excludeTaskId?: string | null;
  enabled?: boolean;
}

export function useDuplicateDetection({
  workspaceId,
  title,
  description,
  excludeTaskId,
  enabled = true,
}: UseDuplicateDetectionProps) {
  const [matches, setMatches] = useState<DuplicateMatch[]>([]);
  const [isChecking, setIsChecking] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const requestIdRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  const dismiss = useCallback(() => {
    setDismissed(true);
  }, []);

  const reset = useCallback(() => {
    setMatches([]);
    setIsChecking(false);
    setDismissed(false);
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    // If not enabled or workspaceId is missing or title is too short, clear matches
    if (!enabled || !workspaceId || title.trim().length < 2) {
      reset();
      return;
    }

    const currentTitle = title.trim();
    const currentDesc = description?.trim() || "";

    // 400ms debounce
    const timer = setTimeout(async () => {
      // Abort any in-flight request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      const controller = new AbortController();
      abortControllerRef.current = controller;

      requestIdRef.current += 1;
      const currentRequestId = requestIdRef.current;

      setIsChecking(true);

      try {
        const response = await apiFetch<DuplicateCheckResponse>(
          `/workspaces/${workspaceId}/tasks/duplicate-check`,
          {
            method: "POST",
            body: JSON.stringify({
              title: currentTitle,
              description: currentDesc || undefined,
              excludeTaskId: excludeTaskId || undefined,
            }),
            signal: controller.signal,
          }
        );

        // Stale response protection: only accept if requestId matches and not aborted
        if (currentRequestId === requestIdRef.current && !controller.signal.aborted) {
          if (response?.success && Array.isArray(response.data?.matches)) {
            setMatches(response.data.matches);
            // If new matches found, reset dismissed state
            if (response.data.matches.length > 0) {
              setDismissed(false);
            }
          } else {
            setMatches([]);
          }
          setIsChecking(false);
        }
      } catch (err: any) {
        // Ignore aborted request errors
        if (err?.name === "AbortError" || controller.signal.aborted) {
          return;
        }
        if (currentRequestId === requestIdRef.current) {
          setIsChecking(false);
        }
      }
    }, 400);

    return () => {
      clearTimeout(timer);
    };
  }, [workspaceId, title, description, excludeTaskId, enabled, reset]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  return {
    matches,
    isChecking,
    dismissed,
    dismiss,
    reset,
  };
}
