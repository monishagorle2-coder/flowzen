"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useWorkspace } from "@/features/workspaces/context/workspace-context";
import { Button } from "@/components/ui/button";
import { CreateWorkspaceDialog } from "@/features/workspaces/components/create-workspace-dialog";
import { ChevronDown, Briefcase, Plus, Check } from "lucide-react";

export function WorkspaceSwitcher() {
  const { workspaces, activeWorkspace } = useWorkspace();
  const [open, setOpen] = React.useState(false);
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false);
  const router = useRouter();
  const pathname = usePathname();

  React.useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  // If user is on /workspaces without an active workspace selected
  if (!activeWorkspace && pathname === "/workspaces") {
    return (
      <span className="text-xs sm:text-sm font-medium text-muted-foreground truncate">
        Workspace Directory
      </span>
    );
  }

  return (
    <div className="relative min-w-0">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={`Switch workspace (current: ${activeWorkspace?.name || "None"})`}
        className="h-8 gap-1.5 sm:gap-2 border-border/80 bg-background/70 dark:bg-card/70 px-2.5 text-xs font-medium shadow-xs hover:bg-accent"
      >
        <Briefcase className="h-3.5 w-3.5 text-primary shrink-0" />
        <span className="max-w-[100px] sm:max-w-[160px] truncate">
          {activeWorkspace?.name || "Select Workspace"}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 opacity-60 shrink-0 transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
        />
      </Button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setOpen(false)}
          />
          <div
            role="menu"
            aria-label="Workspaces"
            className="flowzen-menu-animate absolute left-0 top-full mt-2 w-60 max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-card p-1.5 shadow-lg z-50"
          >
            <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Your Workspaces
            </div>
            <div className="max-h-60 overflow-y-auto space-y-0.5">
              {workspaces.map((ws) => {
                const isActive = activeWorkspace?.id === ws.id;
                return (
                  <button
                    key={ws.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isActive}
                    onClick={() => {
                      setOpen(false);
                      router.push(`/workspaces/${ws.id}`);
                    }}
                    className={`w-full flex items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      isActive
                        ? "bg-primary/10 text-primary font-medium"
                        : "text-foreground hover:bg-accent hover:text-accent-foreground"
                    }`}
                  >
                    <span className="truncate">{ws.name}</span>
                    {isActive && (
                      <Check className="h-3.5 w-3.5 text-primary ml-2 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
            <div className="border-t border-border mt-1.5 pt-1.5 space-y-0.5">
              <Link
                href="/workspaces"
                onClick={() => setOpen(false)}
                className="w-full flex items-center rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                All Workspaces
              </Link>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  setCreateDialogOpen(true);
                }}
                className="w-full flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Plus className="h-3.5 w-3.5" />
                Create Workspace
              </button>
            </div>
          </div>
        </>
      )}

      <CreateWorkspaceDialog
        open={createDialogOpen}
        onOpenChange={setCreateDialogOpen}
        trigger={null}
      />
    </div>
  );
}
