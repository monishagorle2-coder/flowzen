"use client";

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { apiFetch } from "@/lib/api";
import { SafeWorkspace, WorkspaceListResponse, WorkspaceResponse } from "@/types/workspace";
import { useAuth } from "@/features/auth/context/auth-context";

interface WorkspaceContextType {
  workspaces: SafeWorkspace[];
  activeWorkspace: SafeWorkspace | null;
  loading: boolean;
  refreshWorkspaces: () => Promise<void>;
  setActiveWorkspaceById: (id: string) => Promise<SafeWorkspace | null>;
  createWorkspace: (name: string, description?: string) => Promise<SafeWorkspace>;
}

const WorkspaceContext = createContext<WorkspaceContextType | undefined>(undefined);

export function WorkspaceProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [workspaces, setWorkspaces] = useState<SafeWorkspace[]>([]);
  const [activeWorkspace, setActiveWorkspace] = useState<SafeWorkspace | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshWorkspaces = useCallback(async () => {
    if (!user) {
      setWorkspaces([]);
      setActiveWorkspace(null);
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      const res = await apiFetch<WorkspaceListResponse>("/workspaces");
      if (res?.success && Array.isArray(res.data?.workspaces)) {
        setWorkspaces(res.data.workspaces);
      }
    } catch {
      setWorkspaces([]);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshWorkspaces();
  }, [refreshWorkspaces]);

  const setActiveWorkspaceById = useCallback(async (id: string): Promise<SafeWorkspace | null> => {
    try {
      const res = await apiFetch<WorkspaceResponse>(`/workspaces/${id}`);
      if (res?.success && res.data?.workspace) {
        setActiveWorkspace(res.data.workspace);
        return res.data.workspace;
      }
      return null;
    } catch {
      setActiveWorkspace(null);
      return null;
    }
  }, []);

  const createWorkspace = useCallback(async (name: string, description?: string): Promise<SafeWorkspace> => {
    const res = await apiFetch<WorkspaceResponse>("/workspaces", {
      method: "POST",
      body: JSON.stringify({
        name: name.trim(),
        description: description?.trim() || undefined,
      }),
    });
    if (res?.success && res.data?.workspace) {
      const newWs = res.data.workspace;
      setActiveWorkspace(newWs);
      setWorkspaces((prev) => [newWs, ...prev.filter((w) => w.id !== newWs.id)]);
      return newWs;
    }
    throw new Error("Failed to create workspace");
  }, []);

  return (
    <WorkspaceContext.Provider
      value={{
        workspaces,
        activeWorkspace,
        loading,
        refreshWorkspaces,
        setActiveWorkspaceById,
        createWorkspace,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export function useWorkspace() {
  const context = useContext(WorkspaceContext);
  if (!context) {
    throw new Error("useWorkspace must be used within a WorkspaceProvider");
  }
  return context;
}
