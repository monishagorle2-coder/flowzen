"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { apiFetch } from "@/lib/api";
import {
  CreateTaskInput,
  SmartCaptureResponse,
  SmartCaptureSuggestion,
  SubtaskItem,
  TaskPriority,
} from "@/types/task";
import { Sparkles, Loader2, Plus, Trash2, Calendar, ShieldCheck, Check } from "lucide-react";

interface SmartCaptureDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  workspaceId: string;
  onConfirm: (input: CreateTaskInput) => Promise<unknown>;
}

export function SmartCaptureDialog({
  open,
  onOpenChange,
  workspaceId,
  onConfirm,
}: SmartCaptureDialogProps) {
  const [prompt, setPrompt] = useState("");
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Preview state
  const [preview, setPreview] = useState<SmartCaptureSuggestion | null>(null);
  const [source, setSource] = useState<"gemini" | "deterministic" | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  // Editable preview fields
  const [previewTitle, setPreviewTitle] = useState("");
  const [previewDescription, setPreviewDescription] = useState("");
  const [previewPriority, setPreviewPriority] = useState<TaskPriority>("MEDIUM");
  const [previewDueDate, setPreviewDueDate] = useState<string>("");
  const [previewSubtasks, setPreviewSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");

  const handleGenerate = async () => {
    if (!prompt.trim()) return;

    setError(null);
    setLoading(true);
    try {
      const userTimezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

      const res = await apiFetch<SmartCaptureResponse>(
        `/workspaces/${workspaceId}/ai/smart-capture`,
        {
          method: "POST",
          body: JSON.stringify({
            rawPrompt: prompt.trim(),
            userTimezone,
          }),
        }
      );

      if (res?.success && res.data?.suggestion) {
        const s = res.data.suggestion;
        setPreview(s);
        setSource(res.data.source);
        setLatencyMs(res.data.latencyMs);

        setPreviewTitle(s.title);
        setPreviewDescription(s.description || "");
        setPreviewPriority(s.priority);
        setPreviewDueDate(
          s.dueDate ? new Date(s.dueDate).toISOString().slice(0, 10) : ""
        );
        setPreviewSubtasks(s.subtasks || []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to parse prompt";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleAddSubtask = () => {
    if (!newSubtaskTitle.trim()) return;
    setPreviewSubtasks((prev) => [
      ...prev,
      {
        id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
        title: newSubtaskTitle.trim(),
        completed: false,
      },
    ]);
    setNewSubtaskTitle("");
  };

  const handleRemoveSubtask = (id: string) => {
    setPreviewSubtasks((prev) => prev.filter((s) => s.id !== id));
  };

  const handleToggleSubtask = (id: string) => {
    setPreviewSubtasks((prev) =>
      prev.map((s) => (s.id === id ? { ...s, completed: !s.completed } : s))
    );
  };

  const handleConfirm = async () => {
    if (!previewTitle.trim()) return;

    setError(null);
    setConfirming(true);
    try {
      const payload: CreateTaskInput = {
        title: previewTitle.trim(),
        description: previewDescription.trim() || undefined,
        priority: previewPriority,
        dueDate: previewDueDate ? new Date(previewDueDate).toISOString() : null,
        subtasks: previewSubtasks,
      };

      await onConfirm(payload);
      handleClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create task";
      setError(msg);
    } finally {
      setConfirming(false);
    }
  };

  const handleClose = () => {
    setPrompt("");
    setPreview(null);
    setSource(null);
    setLatencyMs(null);
    setError(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg">Smart Capture</DialogTitle>
              <p className="text-xs text-muted-foreground mt-0.5">
                Parse natural language into a structured preview before saving.
              </p>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 pt-1">
          {error && (
            <div
              role="alert"
              className="p-3 text-xs rounded-lg bg-destructive/10 text-destructive border border-destructive/25 font-medium"
            >
              {error}
            </div>
          )}

          {/* Prompt Input Section */}
          <div className="space-y-2">
            <label htmlFor="smart-prompt" className="text-xs font-semibold text-foreground">
              Natural Language Prompt
            </label>
            <textarea
              id="smart-prompt"
              rows={3}
              maxLength={2000}
              placeholder="e.g. Schedule weekly security audit next Monday with high priority. Steps: 1. Scan dependencies, 2. Review audit logs"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              disabled={loading || confirming}
              className="w-full rounded-lg border border-input bg-background/80 dark:bg-background/50 px-3 py-2 text-sm text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60 disabled:opacity-50 resize-none"
            />
            <div className="flex justify-between items-center text-xs text-muted-foreground">
              <span className="tabular-nums">{prompt.length} / 2000 characters</span>
              <Button
                type="button"
                onClick={handleGenerate}
                disabled={loading || confirming || !prompt.trim()}
                className="gap-1.5 h-8 text-xs font-semibold"
              >
                {loading ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    Analyzing...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    Preview Task
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Structured Preview Card */}
          {preview && (
            <div className="flowzen-fade-animate p-4 rounded-xl border border-primary/25 bg-secondary/40 dark:bg-muted/25 space-y-4">
              <div className="flex items-center justify-between pb-2.5 border-b border-border/70">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  <span className="text-xs font-semibold uppercase tracking-wider text-foreground">
                    Generated Task Preview
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px] h-5 bg-card">
                    {source === "gemini" ? "Remote AI" : "Offline Parser"}
                  </Badge>
                  {latencyMs !== null && (
                    <span className="text-[10px] text-muted-foreground tabular-nums">
                      {latencyMs}ms
                    </span>
                  )}
                </div>
              </div>

              {/* Title Field */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Task Title <span className="text-destructive">*</span>
                </label>
                <Input
                  value={previewTitle}
                  onChange={(e) => setPreviewTitle(e.target.value)}
                  maxLength={200}
                  className="h-9 text-sm font-semibold bg-card"
                />
              </div>

              {/* Description Field */}
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={previewDescription}
                  onChange={(e) => setPreviewDescription(e.target.value)}
                  maxLength={2000}
                  className="w-full rounded-lg border border-input bg-card px-3 py-2 text-xs text-foreground shadow-xs placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60 resize-none"
                />
              </div>

              {/* Metadata Row: Priority & Due Date */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Priority
                  </label>
                  <select
                    value={previewPriority}
                    onChange={(e) => setPreviewPriority(e.target.value as TaskPriority)}
                    className="w-full h-9 rounded-lg border border-input bg-card px-2.5 text-xs font-medium text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60"
                  >
                    <option value="LOW">LOW</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="HIGH">HIGH</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                    <Calendar className="h-3 w-3" /> Due Date
                  </label>
                  <Input
                    type="date"
                    value={previewDueDate}
                    onChange={(e) => setPreviewDueDate(e.target.value)}
                    className="h-9 text-xs bg-card"
                  />
                </div>
              </div>

              {/* Subtasks Section */}
              <div className="space-y-2 pt-2 border-t border-border/60">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-muted-foreground">
                    Subtasks ({previewSubtasks.length}/8)
                  </label>
                </div>

                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {previewSubtasks.map((st) => (
                    <div
                      key={st.id}
                      className="flex items-center gap-2 p-2 rounded-lg border border-border/70 bg-card text-xs"
                    >
                      <button
                        type="button"
                        aria-label={`Toggle subtask ${st.title}`}
                        onClick={() => handleToggleSubtask(st.id)}
                        className={`h-4 w-4 rounded border flex items-center justify-center transition-colors shrink-0 ${
                          st.completed
                            ? "bg-primary border-primary text-primary-foreground"
                            : "border-input bg-background hover:border-primary/50"
                        }`}
                      >
                        {st.completed && <Check className="h-3 w-3" />}
                      </button>
                      <input
                        type="text"
                        aria-label="Edit subtask title"
                        value={st.title}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPreviewSubtasks((prev) =>
                            prev.map((item) =>
                              item.id === st.id ? { ...item, title: val } : item
                            )
                          );
                        }}
                        maxLength={160}
                        className={`flex-1 bg-transparent border-none text-xs focus:outline-none ${
                          st.completed ? "line-through text-muted-foreground" : "text-foreground"
                        }`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        aria-label={`Remove subtask ${st.title}`}
                        onClick={() => handleRemoveSubtask(st.id)}
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  ))}
                </div>

                {previewSubtasks.length < 8 && (
                  <div className="flex gap-2 pt-1">
                    <Input
                      placeholder="Add subtask..."
                      value={newSubtaskTitle}
                      onChange={(e) => setNewSubtaskTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddSubtask();
                        }
                      }}
                      className="h-8 text-xs bg-card"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Add subtask"
                      onClick={handleAddSubtask}
                      className="h-8 px-2.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleClose}
            disabled={confirming}
            className="h-8 text-xs"
          >
            Cancel
          </Button>
          {preview && (
            <Button
              type="button"
              onClick={handleConfirm}
              disabled={confirming || !previewTitle.trim()}
              className="gap-1.5 h-8 text-xs font-semibold"
            >
              {confirming ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Creating Task...
                </>
              ) : (
                <>
                  <Check className="h-3.5 w-3.5" />
                  Confirm & Create Task
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
