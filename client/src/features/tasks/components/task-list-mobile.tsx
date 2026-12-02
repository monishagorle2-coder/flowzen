"use client";

import React, { useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { SafeTask, TaskStatus } from "@/types/task";
import { TaskCard } from "./task-card";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";

interface TaskListMobileProps {
  columns: {
    TODO: SafeTask[];
    IN_PROGRESS: SafeTask[];
    DONE: SafeTask[];
  };
  currentUserId: string;
  userRole?: string;
  onAddTask: (defaultStatus: TaskStatus) => void;
  onEditTask: (task: SafeTask) => void;
  onDeleteTask: (task: SafeTask) => void;
  onQuickStatusChange: (task: SafeTask, newStatus: TaskStatus) => void;
  pendingStatusTaskIds?: string[];
}

export function TaskListMobile({
  columns,
  currentUserId,
  userRole,
  onAddTask,
  onEditTask,
  onDeleteTask,
  onQuickStatusChange,
  pendingStatusTaskIds = [],
}: TaskListMobileProps) {
  const [activeTab, setActiveTab] = useState<TaskStatus>("TODO");

  const currentTasks = columns[activeTab];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val as TaskStatus)}
          className="w-full"
        >
          <TabsList className="grid grid-cols-3 w-full">
            <TabsTrigger value="TODO" className="text-xs">
              To Do ({columns.TODO.length})
            </TabsTrigger>
            <TabsTrigger value="IN_PROGRESS" className="text-xs">
              In Progress ({columns.IN_PROGRESS.length})
            </TabsTrigger>
            <TabsTrigger value="DONE" className="text-xs">
              Done ({columns.DONE.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="flex justify-between items-center px-1">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          {activeTab === "TODO"
            ? "To Do Tasks"
            : activeTab === "IN_PROGRESS"
            ? "In Progress Tasks"
            : "Completed Tasks"}
        </span>
        <Button
          size="sm"
          variant="outline"
          className="h-7 text-xs gap-1"
          onClick={() => onAddTask(activeTab)}
        >
          <Plus className="h-3.5 w-3.5" />
          Add Task
        </Button>
      </div>

      <div className="space-y-3">
        {currentTasks.map((task) => {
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
              isMobile={true}
              isStatusUpdating={pendingStatusTaskIds.includes(task.id)}
            />
          );
        })}

        {currentTasks.length === 0 && (
          <div className="text-center py-12 text-sm text-muted-foreground border border-dashed border-border/80 rounded-xl bg-card/50">
            No tasks in this column.
          </div>
        )}
      </div>
    </div>
  );
}
