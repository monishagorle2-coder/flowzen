"use client";

import React, { useState, useEffect } from "react";
import { useParams } from "next/navigation";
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
  SafeTask,
  TaskPriority,
  TaskStatus,
  SubtaskItem,
  CreateTaskInput,
  UpdateTaskInput,
  DecomposeResponse,
} from "@/types/task";
import { Plus, Trash2, Loader2, Sparkles, RotateCcw, Check } from "lucide-react";
import { useDuplicateDetection } from "../hooks/use-duplicate-detection";
import { DuplicateWarningBanner } from "./duplicate-warning-banner";

interface TaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  task?: SafeTask | null; // null for Create, task for Edit
  defaultStatus?: TaskStatus;
  onSubmit: (input: CreateTaskInput | UpdateTaskInput) => Promise<void>;
  workspaceId?: string;
}

export function TaskDialog({
  open,
  onOpenChange,
  task,
  defaultStatus = "TODO",
  onSubmit,
  workspaceId: propWorkspaceId,
}: TaskDialogProps) {
  const params = useParams();
  const workspaceId = propWorkspaceId || (params?.workspaceId as string);
  const isEditing = Boolean(task);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("MEDIUM");
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [dueDate, setDueDate] = useState<string>("");
  const [subtasks, setSubtasks] = useState<SubtaskItem[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Decomposition state
  const [decomposing, setDecomposing] = useState(false);
  const [decompMode, setDecompMode] = useState<"explicit" | "heuristic" | null>(null);
  const [showDecomposeChoice, setShowDecomposeChoice] = useState(false);
  const [pendingDecomposed, setPendingDecomposed] = useState<SubtaskItem[]>([]);
  const [previousSubtasksSnapshot, setPreviousSubtasksSnapshot] = useState<SubtaskItem[] | null>(null);

  // Duplicate detection hook
  const {
    matches: duplicateMatches,
    isChecking: isCheckingDuplicates,
    dismissed: duplicateDismissed,
    dismiss: dismissDuplicates,
    reset: resetDuplicates,
  } = useDuplicateDetection({
    workspaceId,
    title,
    description,
    excludeTaskId: task?.id,
    enabled: open,
  });

  useEffect(() => {
    if (task) {
      setTitle(task.title);
      setDescription(task.description || "");
      setPriority(task.priority);
      setStatus(task.status);
      setDueDate(
        task.dueDate ? new Date(task.dueDate).toISOString().slice(0, 10) : ""
      );
      setSubtasks(task.subtasks || []);
    } else {
      setTitle("");
      setDescription("");
      setPriority("MEDIUM");
      setStatus(defaultStatus);
      setDueDate("");
      setSubtasks([]);
    }
    setError(null);
    setDecompMode(null);
    setShowDecomposeChoice(false);
    setPendingDecomposed([]);
    setPreviousSubtasksSnapshot(null);
    resetDuplicates();
  }, [task, defaultStatus, open, resetDuplicates]);

  const handleDecompose = async () => {
    if (!title.trim()) {
      setError("Please enter a task title before decomposing into subtasks.");
      return;
    }
    if (!workspaceId) {
      setError("Workspace identifier missing.");
      return;
    }

    setError(null);
    setDecomposing(true);

    try {
      const userTimezone =
        Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

      const res = await apiFetch<DecomposeResponse>(
        `/workspaces/${workspaceId}/ai/decompose`,
        {
          method: "POST",
          body: JSON.stringify({
            title: title.trim(),
            description: description.trim() || undefined,
            userTimezone,
          }),
        }
      );

      if (res?.success && Array.isArray(res.data?.subtasks)) {
        const generated = res.data.subtasks;
        setDecompMode(res.data.mode);

        if (subtasks.length > 0) {
          // User already entered manual subtasks -> Prompt Append vs Replace
          setPendingDecomposed(generated);
          setShowDecomposeChoice(true);
        } else {
          // No prior subtasks -> Apply directly
          setPreviousSubtasksSnapshot([]);
          setSubtasks(generated);
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to decompose task";
      setError(msg);
    } finally {
      setDecomposing(false);
    }
  };

  const handleApplyAppend = () => {
    setPreviousSubtasksSnapshot([...subtasks]);
    // Append newly decomposed items with fresh unique IDs up to max 50
    const freshNewItems = pendingDecomposed.map((item, idx) => ({
      id: `sub_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      title: item.title,
      completed: false,
    }));
    setSubtasks((prev) => [...prev, ...freshNewItems].slice(0, 50));
    setShowDecomposeChoice(false);
    setPendingDecomposed([]);
  };

  const handleApplyReplace = () => {
    setPreviousSubtasksSnapshot([...subtasks]);
    const freshNewItems = pendingDecomposed.map((item, idx) => ({
      id: `sub_${Date.now()}_${idx}_${Math.random().toString(36).substring(2, 6)}`,
      title: item.title,
      completed: false,
    }));
    setSubtasks(freshNewItems);
    setShowDecomposeChoice(false);
    setPendingDecomposed([]);
  };

  const handleDismissChoice = () => {
    setShowDecomposeChoice(false);
    setPendingDecomposed([]);
  };

  const handleRevertDecomposition = () => {
    if (previousSubtasksSnapshot) {
      setSubtasks(previousSubtasksSnapshot);
      setPreviousSubtasksSnapshot(null);
      setDecompMode(null);
    }
  };

  const handleAddSubtask = () => {
    if (!newSubtaskTitle.trim()) return;
    setSubtasks((prev) => [
      ...prev,
      {
        id: `sub_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        title: newSubtaskTitle.trim(),
        completed: false,
      },
    ]);
    setNewSubtaskTitle("");
  };

  const handleRemoveSubtask = (id: string) => {
    setSubtasks((prev) => prev.filter((s) => s.id !== id));
  };

  const handleToggleSubtask = (id: string) => {
    setSubtasks((prev) =>
      prev.map((s) => (s.id === id ? { ...s, completed: !s.completed } : s))
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    setError(null);
    setSubmitting(true);

    try {
      const payload: CreateTaskInput | UpdateTaskInput = {
        title: title.trim(),
        description: description.trim() || null,
        priority,
        dueDate: dueDate ? new Date(dueDate).toISOString() : null,
        subtasks,
      };

      if (isEditing) {
        (payload as UpdateTaskInput).status = status;
      }

      await onSubmit(payload);
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save task";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEditing ? "Edit Task" : "Create New Task"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div
              role="alert"
              className="p-3 text-sm rounded-lg bg-destructive/10 text-destructive border border-destructive/25 font-medium"
            >
              {error}
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="task-title" className="text-sm font-medium text-foreground">
              Task Title <span className="text-destructive">*</span>
            </label>
            <Input
              id="task-title"
              required
              maxLength={200}
              placeholder="e.g. Implement user dashboard layout"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={submitting}
            />
          </div>

          <DuplicateWarningBanner
            matches={duplicateMatches}
            isChecking={isCheckingDuplicates}
            dismissed={duplicateDismissed}
            onDismiss={dismissDuplicates}
          />

          <div className="space-y-1.5">
            <label htmlFor="task-desc" className="text-sm font-medium text-foreground">
              Description
            </label>
            <textarea
              id="task-desc"
              rows={3}
              maxLength={2000}
              placeholder="Add optional task details or notes..."
              className="flex w-full rounded-lg border border-input bg-background/80 dark:bg-background/50 px-3 py-2 text-sm text-foreground shadow-xs transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60 disabled:cursor-not-allowed disabled:opacity-50"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="task-priority" className="text-sm font-medium text-foreground">
                Priority
              </label>
              <select
                id="task-priority"
                className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60"
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                disabled={submitting}
              >
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="task-due-date" className="text-sm font-medium text-foreground">
                Due Date
              </label>
              <Input
                id="task-due-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={submitting}
              />
            </div>
          </div>

          {isEditing && (
            <div className="space-y-1.5">
              <label htmlFor="task-status" className="text-sm font-medium text-foreground">
                Status
              </label>
              <select
                id="task-status"
                className="flex h-9 w-full rounded-lg border border-input bg-card px-3 py-1 text-sm text-foreground shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60"
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                disabled={submitting}
              >
                <option value="TODO">To Do</option>
                <option value="IN_PROGRESS">In Progress</option>
                <option value="DONE">Done</option>
              </select>
            </div>
          )}

          {/* Subtasks Section */}
          <div className="space-y-2.5 pt-3 border-t border-border/80">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-sm font-medium text-foreground">Subtasks</span>
                {decompMode === "heuristic" && (
                  <Badge
                    variant="outline"
                    className="text-[10px] h-4 px-1.5 text-primary border-primary/30 bg-primary/5"
                  >
                    AI suggested workflow
                  </Badge>
                )}
                {previousSubtasksSnapshot !== null && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleRevertDecomposition}
                    className="h-5 px-1.5 text-[10px] gap-1 text-muted-foreground hover:text-foreground"
                    title="Revert to previous subtasks"
                  >
                    <RotateCcw className="h-2.5 w-2.5" /> Revert
                  </Button>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {subtasks.filter((s) => s.completed).length}/{subtasks.length}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDecompose}
                  disabled={decomposing || submitting || !title.trim()}
                  className="h-7 px-2.5 text-[11px] font-medium gap-1 text-primary border-primary/30 bg-primary/[0.06] hover:bg-primary/12"
                  title="Break down task into subtasks using AI"
                >
                  {decomposing ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Sparkles className="h-3 w-3" />
                  )}
                  Decompose with AI
                </Button>
              </div>
            </div>

            {/* Decompose Choice Modal / Banner */}
            {showDecomposeChoice && (
              <div className="flowzen-fade-animate p-3 rounded-lg border border-primary/30 bg-primary/[0.06] space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    Generated {pendingDecomposed.length} subtasks
                  </span>
                  <span className="text-[11px] text-muted-foreground">
                    Choose how to apply:
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    onClick={handleApplyAppend}
                    className="h-7 text-xs flex-1"
                  >
                    Append ({subtasks.length})
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleApplyReplace}
                    className="h-7 text-xs flex-1"
                  >
                    Replace all
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleDismissChoice}
                    className="h-7 text-xs px-2"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              <Input
                aria-label="New subtask title"
                placeholder="Add subtask..."
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddSubtask();
                  }
                }}
                disabled={submitting}
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                aria-label="Add subtask"
                onClick={handleAddSubtask}
                disabled={submitting || !newSubtaskTitle.trim()}
                className="h-9 px-3"
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>

            <div className="space-y-1.5 max-h-40 overflow-y-auto pt-1">
              {subtasks.map((st) => (
                <div
                  key={st.id}
                  className="flex items-center justify-between gap-2 p-2 rounded-lg border border-border/60 bg-secondary/45 text-xs"
                >
                  <label className="flex items-center gap-2 cursor-pointer select-none flex-1 truncate">
                    <input
                      type="checkbox"
                      checked={st.completed}
                      onChange={() => handleToggleSubtask(st.id)}
                      className="rounded border-input accent-primary"
                    />
                    <span
                      className={`truncate ${
                        st.completed
                          ? "line-through text-muted-foreground"
                          : "text-foreground"
                      }`}
                    >
                      {st.title}
                    </span>
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove subtask ${st.title}`}
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() => handleRemoveSubtask(st.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter className="pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !title.trim()}>
              {submitting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : isEditing ? (
                "Save Changes"
              ) : (
                "Create Task"
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
