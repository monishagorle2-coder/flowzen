import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { applyOptimisticTaskStatus } from "@/features/tasks/lib/task-status-utils";
import type { SafeTask } from "@/types/task";

describe("Frontend Vitest & React Testing Library Smoke Test", () => {
  it("resolves @/ alias and exercises pure frontend utilities", () => {
    const mockTasks: SafeTask[] = [
      {
        id: "task-1",
        title: "Verify RTL setup",
        description: null,
        status: "TODO",
        priority: "MEDIUM",
        dueDate: null,
        subtasks: [],
        workspaceId: "ws-1",
        ownerId: "user-1",
        createdAt: "2026-12-25T10:00:00.000Z",
        updatedAt: "2026-12-25T10:00:00.000Z",
      },
    ];

    const result = applyOptimisticTaskStatus(mockTasks, "task-1", "IN_PROGRESS");
    expect(result.previousStatus).toBe("TODO");
    expect(result.nextTasks[0].status).toBe("IN_PROGRESS");
  });

  it("renders React 19 UI components, handles user interactions, and provides jsdom browser mocks", async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();

    render(
      <Button type="button" onClick={onClick}>
        Create Task
      </Button>
    );

    const button = screen.getByRole("button", { name: "Create Task" });
    expect(button).toBeInTheDocument();

    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);

    expect(typeof window.matchMedia).toBe("function");
    expect(typeof globalThis.ResizeObserver).toBe("function");
    expect(typeof useRouter().push).toBe("function");

    window.localStorage.setItem("flowzen-smoke", "ok");
    expect(window.localStorage.getItem("flowzen-smoke")).toBe("ok");
  });

  it("cleans up DOM and localStorage automatically between tests", () => {
    expect(screen.queryByRole("button", { name: "Create Task" })).not.toBeInTheDocument();
    expect(window.localStorage.getItem("flowzen-smoke")).toBeNull();
  });
});
