"use client";

import React from "react";
import Link from "next/link";
import { WorkspaceSwitcher } from "./workspace-switcher";
import { UserNav } from "./user-nav";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { useSocket } from "@/hooks/use-socket";

export function AppHeader() {
  const { connected } = useSocket();

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full items-center justify-between gap-2 border-b border-border/80 bg-card/85 px-3 sm:px-6 backdrop-blur-md">
      <div className="flex items-center gap-2.5 sm:gap-4 min-w-0">
        <Link
          href="/workspaces"
          className="flex items-center gap-2 font-bold tracking-tight text-foreground transition-opacity hover:opacity-90 shrink-0 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-black shadow-xs shadow-primary/30">
            F
          </span>
          <span className="hidden sm:inline-block text-[15px]">Flowzen</span>
        </Link>
        <div className="h-4 w-px bg-border shrink-0" />
        <WorkspaceSwitcher />
      </div>

      <div className="flex items-center gap-2 sm:gap-3 shrink-0">
        <div
          className="flex items-center gap-1.5 rounded-full border border-border/80 bg-secondary/60 px-2 sm:px-2.5 py-1 text-xs font-medium"
          title={connected ? "Real-time sync active" : "Reconnecting..."}
          aria-label={connected ? "Real-time connection: Connected" : "Real-time connection: Connecting"}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              connected ? "bg-emerald-500 animate-pulse" : "bg-amber-500"
            }`}
          />
          <span className="hidden sm:inline text-muted-foreground">
            {connected ? "Connected" : "Connecting..."}
          </span>
        </div>
        <ThemeToggle />
        <UserNav />
      </div>
    </header>
  );
}
