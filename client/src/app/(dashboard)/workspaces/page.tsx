"use client";

import React from "react";
import { WorkspaceList } from "@/features/workspaces/components/workspace-list";
import { CreateWorkspaceDialog } from "@/features/workspaces/components/create-workspace-dialog";

export default function WorkspacesPage() {
  return (
    <div className="max-w-7xl mx-auto px-4 md:px-8 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-6 border-b border-border/80">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
            Workspaces
          </h1>
          <p className="text-sm text-muted-foreground mt-1.5">
            Select a collaborative workspace to manage tasks or create a new team space.
          </p>
        </div>
        <CreateWorkspaceDialog />
      </div>

      <WorkspaceList />
    </div>
  );
}
