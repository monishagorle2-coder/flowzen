"use client";

import React, { useState } from "react";
import { useParams } from "next/navigation";
import { useAuth } from "@/features/auth/context/auth-context";
import { useWorkspace } from "@/features/workspaces/context/workspace-context";
import { useTasks } from "@/features/tasks/hooks/use-tasks";
import { KanbanBoard } from "@/features/tasks/components/kanban-board";
import { TaskListMobile } from "@/features/tasks/components/task-list-mobile";
import { TaskDialog } from "@/features/tasks/components/task-dialog";
import { SmartCaptureDialog } from "@/features/tasks/components/smart-capture-dialog";
import { TaskDeleteDialog } from "@/features/tasks/components/task-delete-dialog";
import { TaskFilters } from "@/features/tasks/components/task-filters";
import { AIOpsDrawer } from "@/features/ai-ops/components/ai-ops-drawer";
import { useAITraces } from "@/features/ai-ops/hooks/use-ai-traces";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SafeTask, TaskStatus, CreateTaskInput, UpdateTaskInput } from "@/types/task";
import { Plus, Loader2, Sparkles, Activity, AlertCircle, X } from "lucide-react";

export default function WorkspaceBoardPage() {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();

  const {
    columns,
    loading,
    searchQuery,
    setSearchQuery,
    priorityFilter,
    setPriorityFilter,
    pendingStatusTaskIds,
    statusError,
    clearStatusError,
    createTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
    setTasks,
  } = useTasks(workspaceId);

  // Dialog State
  const [taskDialogOpen, setTaskDialogOpen] = useState(false);
  const [smartCaptureOpen, setSmartCaptureOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<SafeTask | null>(null);
  const [defaultStatus, setDefaultStatus] = useState<TaskStatus>("TODO");

  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingTask, setDeletingTask] = useState<SafeTask | null>(null);
  const [aiOpsOpen, setAiOpsOpen] = useState(false);

  const {
    traces: aiTraces,
    loading: aiTracesLoading,
    refreshing: aiTracesRefreshing,
    error: aiTracesError,
    connected: aiSocketConnected,
    stats: aiTraceStats,
    refresh: refreshAiTraces,
  } = useAITraces(workspaceId);

  const handleOpenCreate = (status: TaskStatus = "TODO") => {
    setEditingTask(null);
    setDefaultStatus(status);
    setTaskDialogOpen(true);
  };

  const handleOpenEdit = (task: SafeTask) => {
    setEditingTask(task);
    setTaskDialogOpen(true);
  };

  const handleOpenDelete = (task: SafeTask) => {
    setDeletingTask(task);
    setDeleteDialogOpen(true);
  };

  const handleTaskDialogSubmit = async (
    input: CreateTaskInput | UpdateTaskInput
  ) => {
    if (editingTask) {
      await updateTask(editingTask.id, input as UpdateTaskInput);
    } else {
      await createTask({
        ...(input as CreateTaskInput),
        // If not specified, use column default
      });
    }
  };

  const handleStatusChange = async (taskId: string, newStatus: TaskStatus) => {
    try {
      await updateTaskStatus(taskId, newStatus);
    } catch {
      // useTasks captures the error state and rolls back the task status
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center items-center py-32">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const role = activeWorkspace?.role || "MEMBER";

  return (
    <div className="max-w-[1600px] mx-auto px-4 md:px-8 py-6 space-y-6">
      {/* Top Banner: Workspace Details & Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-border/80">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            <h1 className="text-2xl font-bold tracking-tight text-foreground truncate">
              {activeWorkspace?.name || "Task Board"}
            </h1>
            <Badge variant={role === "OWNER" ? "default" : role === "ADMIN" ? "secondary" : "outline"}>
              {role}
            </Badge>
          </div>
          {activeWorkspace?.description && (
            <p className="text-xs sm:text-sm text-muted-foreground mt-1 max-w-xl leading-relaxed">
              {activeWorkspace.description}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <TaskFilters
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            priorityFilter={priorityFilter}
            onPriorityChange={setPriorityFilter}
          />

          <Button
            type="button"
            variant="outline"
            onClick={() => setAiOpsOpen(true)}
            className="gap-1.5 h-9 text-xs font-medium"
            aria-label="Open Live AI Ops telemetry drawer"
          >
            <Activity className="h-4 w-4 text-primary" />
            <span>AI Ops</span>
            {aiTraceStats.total > 0 && (
              <Badge variant="secondary" className="px-1.5 py-0 text-[10px] tabular-nums">
                {aiTraceStats.total}
              </Badge>
            )}
          </Button>

          <Button
            type="button"
            variant="outline"
            onClick={() => setSmartCaptureOpen(true)}
            className="gap-1.5 h-9 text-xs border-primary/30 bg-primary/[0.08] hover:bg-primary/15 text-primary font-semibold"
          >
            <Sparkles className="h-4 w-4" />
            Smart Capture
          </Button>

          <Button
            type="button"
            onClick={() => handleOpenCreate("TODO")}
            className="gap-1.5 h-9 text-xs font-semibold"
          >
            <Plus className="h-4 w-4" />
            New Task
          </Button>
        </div>
      </div>

      {statusError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{statusError}</span>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive hover:bg-destructive/15"
            onClick={clearStatusError}
            aria-label="Dismiss status error"
          >
            <X className="h-3.5 w-3.5" />
          </Button>
        </div>
      )}

      {/* Desktop Kanban Board View (Hidden on small screens) */}
      <div className="hidden md:block">
        <KanbanBoard
          columns={columns}
          currentUserId={user?.id || ""}
          userRole={role}
          onStatusChange={handleStatusChange}
          onAddTask={handleOpenCreate}
          onEditTask={handleOpenEdit}
          onDeleteTask={handleOpenDelete}
          pendingStatusTaskIds={pendingStatusTaskIds}
        />
      </div>

      {/* Mobile Tabbed View (Visible only on small screens) */}
      <div className="block md:hidden">
        <TaskListMobile
          columns={columns}
          currentUserId={user?.id || ""}
          userRole={role}
          onAddTask={handleOpenCreate}
          onEditTask={handleOpenEdit}
          onDeleteTask={handleOpenDelete}
          onQuickStatusChange={(task, newStatus) =>
            handleStatusChange(task.id, newStatus)
          }
          pendingStatusTaskIds={pendingStatusTaskIds}
        />
      </div>

      {/* Modals */}
      <SmartCaptureDialog
        open={smartCaptureOpen}
        onOpenChange={setSmartCaptureOpen}
        workspaceId={workspaceId}
        onConfirm={createTask}
      />

      <TaskDialog
        open={taskDialogOpen}
        onOpenChange={setTaskDialogOpen}
        task={editingTask}
        defaultStatus={defaultStatus}
        onSubmit={handleTaskDialogSubmit}
        workspaceId={workspaceId}
      />

      <TaskDeleteDialog
        open={deleteDialogOpen}
        onOpenChange={setDeleteDialogOpen}
        task={deletingTask}
        onConfirm={deleteTask}
      />

      <AIOpsDrawer
        open={aiOpsOpen}
        onOpenChange={setAiOpsOpen}
        workspaceName={activeWorkspace?.name}
        traces={aiTraces}
        loading={aiTracesLoading}
        refreshing={aiTracesRefreshing}
        error={aiTracesError}
        connected={aiSocketConnected}
        stats={aiTraceStats}
        onRefresh={refreshAiTraces}
      />
    </div>
  );
}
