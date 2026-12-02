"use client";

import React from "react";
import { useAuth } from "@/features/auth/context/auth-context";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LogOut, User } from "lucide-react";

export function UserNav() {
  const { user, logout } = useAuth();

  if (!user) return null;

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <div className="flex items-center gap-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10 border border-primary/20 text-xs font-semibold text-primary shrink-0">
          <User className="h-4 w-4" />
        </div>
        <div className="hidden md:flex flex-col text-left">
          <span className="text-xs font-semibold leading-tight text-foreground">
            {user.name || user.email.split("@")[0]}
          </span>
          <span className="text-[11px] text-muted-foreground truncate max-w-[140px]">
            {user.email}
          </span>
        </div>
        <Badge variant="outline" className="hidden lg:inline-flex text-[10px] px-1.5 py-0 h-4 uppercase">
          {user.role}
        </Badge>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        onClick={logout}
        title="Log out"
        aria-label="Log out"
        className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
      >
        <LogOut className="h-4 w-4" />
        <span className="sr-only">Log out</span>
      </Button>
    </div>
  );
}
