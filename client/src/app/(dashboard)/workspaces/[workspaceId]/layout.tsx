"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useWorkspace } from "@/features/workspaces/context/workspace-context";
import { Button } from "@/components/ui/button";
import { Loader2, AlertCircle } from "lucide-react";
import Link from "next/link";

export default function WorkspaceDetailLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const params = useParams();
  const workspaceId = params.workspaceId as string;
  const router = useRouter();
  const { setActiveWorkspaceById, activeWorkspace } = useWorkspace();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    async function loadWorkspace() {
      if (!workspaceId) {
        setLoading(false);
        return;
      }
      if (activeWorkspace && activeWorkspace.id === workspaceId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      const ws = await setActiveWorkspaceById(workspaceId);
      if (!mounted) return;
      if (!ws) {
        setError("Workspace not found or you do not have permission to access it.");
      }
      setLoading(false);
    }

    loadWorkspace();
    return () => {
      mounted = false;
    };
  }, [workspaceId]);

  if (loading) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error || !activeWorkspace) {
    return (
      <div className="min-h-[calc(100vh-3.5rem)] flex flex-col items-center justify-center p-4 text-center">
        <div className="w-12 h-12 rounded-full bg-destructive/15 text-destructive flex items-center justify-center mb-4">
          <AlertCircle className="h-6 w-6" />
        </div>
        <h2 className="text-xl font-bold mb-2">Access Denied</h2>
        <p className="text-sm text-muted-foreground max-w-md mb-6">
          {error || "Unable to load workspace."}
        </p>
        <Button asChild>
          <Link href="/workspaces">Return to Workspaces</Link>
        </Button>
      </div>
    );
  }

  return <>{children}</>;
}
