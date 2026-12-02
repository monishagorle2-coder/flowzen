"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { apiFetch } from "@/lib/api";
import { useSocket } from "@/hooks/use-socket";
import { useRouter } from "next/navigation";
import {
  SafeTask,
  TaskStatus,
  CreateTaskInput,
  UpdateTaskInput,
  TaskListResponse,
  TaskResponse,
} from "@/types/task";
import {
  TaskCreatedPayload,
  TaskUpdatedPayload,
  TaskStatusChangedPayload,
  TaskDeletedPayload,
  WorkspaceErrorPayload,
} from "@/types/socket";
import {
  applyOptimisticTaskStatus,
  reconcileServerTask,
  rollbackTaskStatus,
} from "@/features/tasks/lib/task-status-utils";

export function useTasks(workspaceId: string) {
  const [tasks, setTasks] = useState<SafeTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("ALL");
  const [pendingStatusTaskIds, setPendingStatusTaskIds] = useState<string[]>([]);
  const [statusError, setStatusError] = useState<string | null>(null);
  const { socket, connected } = useSocket();
  const router = useRouter();
  const tasksRef = useRef<SafeTask[]>([]);
  const pendingStatusIdsRef = useRef<Set<string>>(new Set());

  tasksRef.current = tasks;

  const fetchTasks = useCallback(async () => {
    if (!workspaceId) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const res = await apiFetch<TaskListResponse>(
        `/workspaces/${workspaceId}/tasks?limit=100`
      );
      if (res?.success && Array.isArray(res.data?.tasks)) {
        setTasks(res.data.tasks);
      }
    } catch {
      setTasks([]);
    } finally {
      setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  // Real-time synchronization lifecycle via Socket.io
  useEffect(() => {
    if (!socket || !workspaceId) return;

    // Function to join workspace room
    const joinRoom = () => {
      socket.emit("join:workspace", { workspaceId }, (ack: any) => {
        if (ack && !ack.success) {
          console.warn("Failed to join workspace room:", ack.error);
        }
      });
    };

    if (connected) {
      joinRoom();
    }

    // Event Handlers
    const handleTaskCreated = (payload: TaskCreatedPayload) => {
      if (!payload?.task || payload.task.workspaceId !== workspaceId) return;
      setTasks((prev) => {
        // Prevent duplicate if already added
        if (prev.some((t) => t.id === payload.task.id)) {
          return prev.map((t) => (t.id === payload.task.id ? payload.task : t));
        }
        return [payload.task, ...prev];
      });
    };

    const handleTaskUpdated = (payload: TaskUpdatedPayload) => {
      if (!payload?.task || payload.task.workspaceId !== workspaceId) return;
      setTasks((prev) =>
        reconcileServerTask(prev, payload.task, { upsertIfMissing: true })
      );
    };

    const handleTaskStatusChanged = (payload: TaskStatusChangedPayload) => {
      if (!payload?.task || payload.task.workspaceId !== workspaceId) return;
      setTasks((prev) =>
        reconcileServerTask(prev, payload.task, { upsertIfMissing: true })
      );
    };

    const handleTaskDeleted = (payload: TaskDeletedPayload) => {
      if (!payload?.taskId || payload.workspaceId !== workspaceId) return;
      setTasks((prev) => prev.filter((t) => t.id !== payload.taskId));
    };

    const handleWorkspaceError = (payload: WorkspaceErrorPayload) => {
      if (payload?.code === "MEMBERSHIP_REVOKED") {
        alert("Your workspace membership has been revoked.");
        router.push("/workspaces");
      }
    };

    const handleReconnect = () => {
      joinRoom();
      fetchTasks();
    };

    socket.on("task:created", handleTaskCreated);
    socket.on("task:updated", handleTaskUpdated);
    socket.on("task:statusChanged", handleTaskStatusChanged);
    socket.on("task:deleted", handleTaskDeleted);
    socket.on("workspace:error", handleWorkspaceError);
    socket.on("connect", handleReconnect);

    return () => {
      // Leave room and cleanup listeners on workspace switch or unmount
      socket.emit("leave:workspace", { workspaceId });
      socket.off("task:created", handleTaskCreated);
      socket.off("task:updated", handleTaskUpdated);
      socket.off("task:statusChanged", handleTaskStatusChanged);
      socket.off("task:deleted", handleTaskDeleted);
      socket.off("workspace:error", handleWorkspaceError);
      socket.off("connect", handleReconnect);
    };
  }, [socket, connected, workspaceId, fetchTasks, router]);

  const createTask = async (input: CreateTaskInput): Promise<SafeTask> => {
    const res = await apiFetch<TaskResponse>(
      `/workspaces/${workspaceId}/tasks`,
      {
        method: "POST",
        body: JSON.stringify(input),
      }
    );
    if (res?.success && res.data?.task) {
      const newTask = res.data.task;
      setTasks((prev) => {
        if (prev.some((t) => t.id === newTask.id)) return prev;
        return [newTask, ...prev];
      });
      return newTask;
    }
    throw new Error("Failed to create task");
  };

  const updateTask = async (
    taskId: string,
    input: UpdateTaskInput
  ): Promise<SafeTask> => {
    const res = await apiFetch<TaskResponse>(
      `/workspaces/${workspaceId}/tasks/${taskId}`,
      {
        method: "PATCH",
        body: JSON.stringify(input),
      }
    );
    if (res?.success && res.data?.task) {
      const updated = res.data.task;
      setTasks((prev) =>
        prev.map((t) => (t.id === taskId ? updated : t))
      );
      return updated;
    }
    throw new Error("Failed to update task");
  };

  const clearStatusError = useCallback(() => {
    setStatusError(null);
  }, []);

  const updateTaskStatus = async (
    taskId: string,
    newStatus: TaskStatus
  ): Promise<void> => {
    if (!workspaceId || pendingStatusIdsRef.current.has(taskId)) {
      return;
    }

    const currentTask = tasksRef.current.find((t) => t.id === taskId);
    if (!currentTask || currentTask.status === newStatus) {
      return;
    }

    const previousStatus = currentTask.status;
    setStatusError(null);
    pendingStatusIdsRef.current.add(taskId);
    setPendingStatusTaskIds((prev) =>
      prev.includes(taskId) ? prev : [...prev, taskId]
    );

    // Optimistic update
    setTasks((prev) =>
      applyOptimisticTaskStatus(prev, taskId, newStatus).nextTasks
    );

    try {
      const res = await apiFetch<TaskResponse>(
        `/workspaces/${workspaceId}/tasks/${taskId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ status: newStatus }),
        }
      );

      if (!res?.success || !res.data?.task) {
        throw new Error("Failed to update task status");
      }

      setTasks((prev) => reconcileServerTask(prev, res.data.task));
    } catch (err) {
      // Targeted rollback for only the task whose mutation failed
      setTasks((prev) => rollbackTaskStatus(prev, taskId, previousStatus));
      const message =
        err instanceof Error ? err.message : "Failed to update task status";
      setStatusError(message);
      throw err;
    } finally {
      pendingStatusIdsRef.current.delete(taskId);
      setPendingStatusTaskIds((prev) => prev.filter((id) => id !== taskId));
    }
  };

  const deleteTask = async (taskId: string): Promise<void> => {
    await apiFetch(`/workspaces/${workspaceId}/tasks/${taskId}`, {
      method: "DELETE",
    });
    setTasks((prev) => prev.filter((t) => t.id !== taskId));
  };

  const filteredTasks = useMemo(() => {
    return tasks.filter((task) => {
      if (priorityFilter !== "ALL" && task.priority !== priorityFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const matchTitle = task.title.toLowerCase().includes(query);
        const matchDesc = task.description?.toLowerCase().includes(query);
        if (!matchTitle && !matchDesc) return false;
      }
      return true;
    });
  }, [tasks, searchQuery, priorityFilter]);

  const columns = useMemo(() => {
    return {
      TODO: filteredTasks.filter((t) => t.status === "TODO"),
      IN_PROGRESS: filteredTasks.filter((t) => t.status === "IN_PROGRESS"),
      DONE: filteredTasks.filter((t) => t.status === "DONE"),
    };
  }, [filteredTasks]);

  return {
    tasks,
    filteredTasks,
    columns,
    loading,
    searchQuery,
    setSearchQuery,
    priorityFilter,
    setPriorityFilter,
    pendingStatusTaskIds,
    statusError,
    clearStatusError,
    fetchTasks,
    createTask,
    updateTask,
    updateTaskStatus,
    deleteTask,
    setTasks,
  };
}
