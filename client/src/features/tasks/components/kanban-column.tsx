"use client";

import React from "react";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { SafeTask, TaskStatus } from "@/types/task";
import { TaskCard } from "./task-card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";

interface KanbanColumnProps {
  id: TaskStatus;
  title: string;
  tasks: SafeTask[];
  currentUserId: string;
  userRole?: string;
  onAddTask: (defaultStatus: TaskStatus) => void;
  onEditTask: (task: SafeTask) => void;
  onDeleteTask: (task: SafeTask) => void;
  onQuickStatusChange?: (task: SafeTask, newStatus: TaskStatus) => void;
  pendingStatusTaskIds?: string[];
}

export function KanbanColumn({
  id,
  title,
  tasks,
  currentUserId,
  userRole,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onQuickStatusChange,
  pendingStatusTaskIds = [],
}: KanbanColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id,
  });

  const taskIds = tasks.map((t) => t.id);

  const getStatusAccent = () => {
    switch (id) {
      case "TODO":
        return {
          borderTop: "border-t-slate-400 dark:border-t-slate-500",
          dot: "bg-slate-400 dark:bg-slate-500",
        };
      case "IN_PROGRESS":
        return {
          borderTop: "border-t-amber-500",
          dot: "bg-amber-500",
        };
      case "DONE":
        return {
          borderTop: "border-t-emerald-500",
          dot: "bg-emerald-500",
        };
    }
  };

  const accent = getStatusAccent();

  return (
    <div
      ref={setNodeRef}
      className={`flex flex-col rounded-xl border border-border/80 bg-secondary/45 dark:bg-card/45 p-3.5 border-t-[3px] ${accent.borderTop} min-h-[500px] transition-all duration-150 ${
        isOver
          ? "bg-primary/[0.05] border-primary/50 ring-2 ring-primary/25"
          : ""
      }`}
    >
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-border/60">
        <div className="flex items-center gap-2">
          <span className={`h-2 w-2 rounded-full ${accent.dot}`} />
          <h3 className="font-semibold text-sm tracking-tight text-foreground">
            {title}
          </h3>
          <span className="flex h-5 min-w-[22px] items-center justify-center rounded-full bg-card border border-border/70 px-1.5 text-[11px] font-semibold tabular-nums text-muted-foreground shadow-xs">
            {tasks.length}
          </span>
        </div>

        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-card"
          onClick={() => onAddTask(id)}
          title={`Add task to ${title}`}
          aria-label={`Add task to ${title}`}
        >
          <Plus className="h-4 w-4" />
          <span className="sr-only">Add Task</span>
        </Button>
      </div>

      <SortableContext items={taskIds} strategy={verticalListSortingStrategy}>
        <div className="flex flex-col gap-3 flex-1 overflow-y-auto pr-0.5">
          {tasks.map((task) => {
            const canModify =
              userRole === "OWNER" ||
              userRole === "ADMIN" ||
              task.ownerId === currentUserId;

            return (
              <TaskCard
                key={task.id}
                task={task}
                canModify={canModify}
                onEdit={onEditTask}
                onDelete={onDeleteTask}
                onQuickStatusChange={onQuickStatusChange}
                isStatusUpdating={pendingStatusTaskIds.includes(task.id)}
              />
            );
          })}

          {tasks.length === 0 && (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center text-xs text-muted-foreground border border-dashed border-border/70 rounded-lg bg-card/40">
              <span>No tasks in {title}</span>
            </div>
          )}
        </div>
      </SortableContext>
    </div>
  );
}
