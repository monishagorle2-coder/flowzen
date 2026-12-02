"use client";

import React from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SafeTask, TaskPriority, TaskStatus } from "@/types/task";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/utils";
import {
  Calendar,
  CheckSquare,
  Edit2,
  Trash2,
  GripVertical,
  CheckCircle2,
  Clock,
  Circle,
} from "lucide-react";

interface TaskCardProps {
  task: SafeTask;
  canModify: boolean;
  onEdit?: (task: SafeTask) => void;
  onDelete?: (task: SafeTask) => void;
  onQuickStatusChange?: (task: SafeTask, newStatus: TaskStatus) => void;
  isMobile?: boolean;
  isStatusUpdating?: boolean;
}

export function TaskCard({
  task,
  canModify,
  onEdit,
  onDelete,
  onQuickStatusChange,
  isMobile = false,
  isStatusUpdating = false,
}: TaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    disabled: isMobile,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  };

  const priorityBadgeVariant: Record<
    TaskPriority,
    "outline" | "warning" | "destructive"
  > = {
    LOW: "outline",
    MEDIUM: "warning",
    HIGH: "destructive",
  };

  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;
  const totalSubtasks = task.subtasks.length;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group relative rounded-xl border border-border/90 bg-card p-3.5 shadow-xs hover:border-primary/40 hover:shadow-md transition-all duration-150 flex flex-col justify-between gap-3 text-card-foreground select-none ${
        isDragging ? "ring-2 ring-primary/40 shadow-lg" : ""
      }`}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <Badge
            variant={priorityBadgeVariant[task.priority]}
            className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5"
          >
            {task.priority}
          </Badge>

          <div className="flex items-center gap-0.5">
            {canModify && (
              <>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-foreground hover:bg-accent"
                  onClick={() => onEdit?.(task)}
                  title="Edit task"
                  aria-label={`Edit task ${task.title}`}
                >
                  <Edit2 className="h-3.5 w-3.5" />
                  <span className="sr-only">Edit</span>
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                  onClick={() => onDelete?.(task)}
                  title="Delete task"
                  aria-label={`Delete task ${task.title}`}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span className="sr-only">Delete</span>
                </Button>
              </>
            )}

            {!isMobile && (
              <div
                {...attributes}
                {...listeners}
                aria-label={`Reorder task ${task.title}`}
                title="Drag to move between columns"
                className="cursor-grab rounded p-1 text-muted-foreground/70 hover:text-foreground hover:bg-accent active:cursor-grabbing focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <GripVertical className="h-4 w-4" />
              </div>
            )}
          </div>
        </div>

        <h4 className="font-semibold text-sm leading-snug break-words text-foreground">
          {task.title}
        </h4>

        {task.description && (
          <p className="text-xs text-muted-foreground line-clamp-3 leading-relaxed whitespace-pre-wrap">
            {task.description}
          </p>
        )}
      </div>

      <div className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-3 tabular-nums">
          {task.dueDate && (
            <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Calendar className="h-3.5 w-3.5 text-primary/80" />
              <span>{formatDate(task.dueDate)}</span>
            </div>
          )}

          {totalSubtasks > 0 && (
            <div className="flex items-center gap-1 text-[11px] font-medium">
              <CheckSquare className="h-3.5 w-3.5 text-primary" />
              <span>
                {completedSubtasks}/{totalSubtasks}
              </span>
            </div>
          )}
        </div>

        {/* Quick status change buttons (Desktop & Mobile) */}
        {onQuickStatusChange && canModify && (
          <div className="flex flex-wrap items-center gap-1 ml-auto">
            {task.status !== "TODO" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isStatusUpdating}
                className="h-6 px-2 text-[11px] font-medium gap-1 text-slate-700 dark:text-slate-300 hover:bg-secondary"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickStatusChange(task, "TODO");
                }}
              >
                <Circle className="h-2.5 w-2.5" />
                To Do
              </Button>
            )}
            {task.status !== "IN_PROGRESS" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isStatusUpdating}
                className="h-6 px-2 text-[11px] font-medium gap-1 text-amber-700 dark:text-amber-400 hover:bg-amber-500/12"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickStatusChange(task, "IN_PROGRESS");
                }}
              >
                <Clock className="h-2.5 w-2.5" />
                In Progress
              </Button>
            )}
            {task.status !== "DONE" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isStatusUpdating}
                className="h-6 px-2 text-[11px] font-medium gap-1 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-500/12"
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickStatusChange(task, "DONE");
                }}
              >
                <CheckCircle2 className="h-2.5 w-2.5" />
                Done
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
