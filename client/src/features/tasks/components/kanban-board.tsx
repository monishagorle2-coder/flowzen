"use client";

import React from "react";
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  PointerSensor,
  useSensor,
  useSensors,
  closestCorners,
} from "@dnd-kit/core";
import { SafeTask, TaskStatus } from "@/types/task";
import { KanbanColumn } from "./kanban-column";
import { TaskCard } from "./task-card";

interface KanbanBoardProps {
  columns: {
    TODO: SafeTask[];
    IN_PROGRESS: SafeTask[];
    DONE: SafeTask[];
  };
  currentUserId: string;
  userRole?: string;
  onStatusChange: (taskId: string, newStatus: TaskStatus) => void;
  onAddTask: (defaultStatus: TaskStatus) => void;
  onEditTask: (task: SafeTask) => void;
  onDeleteTask: (task: SafeTask) => void;
  pendingStatusTaskIds?: string[];
}

export function KanbanBoard({
  columns,
  currentUserId,
  userRole,
  onStatusChange,
  onAddTask,
  onEditTask,
  onDeleteTask,
  pendingStatusTaskIds = [],
}: KanbanBoardProps) {
  const [activeTask, setActiveTask] = React.useState<SafeTask | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 5,
      },
    })
  );

  const allTasks = React.useMemo(() => {
    return [...columns.TODO, ...columns.IN_PROGRESS, ...columns.DONE];
  }, [columns]);

  const handleDragStart = (event: DragStartEvent) => {
    const { active } = event;
    const task = allTasks.find((t) => t.id === active.id);
    if (task) {
      setActiveTask(task);
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    setActiveTask(null);

    if (!over) return;

    const activeTaskId = active.id as string;
    const overId = over.id as string;

    // Determine target status
    let targetStatus: TaskStatus | null = null;

    if (overId === "TODO" || overId === "IN_PROGRESS" || overId === "DONE") {
      targetStatus = overId as TaskStatus;
    } else {
      // Dropped over another task
      const targetTask = allTasks.find((t) => t.id === overId);
      if (targetTask) {
        targetStatus = targetTask.status;
      }
    }

    if (!targetStatus) return;

    const sourceTask = allTasks.find((t) => t.id === activeTaskId);
    if (!sourceTask || sourceTask.status === targetStatus) return;

    // Enforce role authorization before dispatching
    const canModify =
      userRole === "OWNER" ||
      userRole === "ADMIN" ||
      sourceTask.ownerId === currentUserId;

    if (!canModify) return;

    onStatusChange(activeTaskId, targetStatus);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <KanbanColumn
          id="TODO"
          title="To Do"
          tasks={columns.TODO}
          currentUserId={currentUserId}
          userRole={userRole}
          onAddTask={onAddTask}
          onEditTask={onEditTask}
          onDeleteTask={onDeleteTask}
          onQuickStatusChange={(task, newStatus) =>
            onStatusChange(task.id, newStatus)
          }
          pendingStatusTaskIds={pendingStatusTaskIds}
        />
        <KanbanColumn
          id="IN_PROGRESS"
          title="In Progress"
          tasks={columns.IN_PROGRESS}
          currentUserId={currentUserId}
          userRole={userRole}
          onAddTask={onAddTask}
          onEditTask={onEditTask}
          onDeleteTask={onDeleteTask}
          onQuickStatusChange={(task, newStatus) =>
            onStatusChange(task.id, newStatus)
          }
          pendingStatusTaskIds={pendingStatusTaskIds}
        />
        <KanbanColumn
          id="DONE"
          title="Done"
          tasks={columns.DONE}
          currentUserId={currentUserId}
          userRole={userRole}
          onAddTask={onAddTask}
          onEditTask={onEditTask}
          onDeleteTask={onDeleteTask}
          onQuickStatusChange={(task, newStatus) =>
            onStatusChange(task.id, newStatus)
          }
          pendingStatusTaskIds={pendingStatusTaskIds}
        />
      </div>

      <DragOverlay>
        {activeTask ? (
          <div className="w-[320px]">
            <TaskCard task={activeTask} canModify={false} />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
