"use client";

import React from "react";
import Link from "next/link";
import { useWorkspace } from "../context/workspace-context";
import { Card, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CreateWorkspaceDialog } from "./create-workspace-dialog";
import { formatDate } from "@/lib/utils";
import { ArrowRight, Briefcase, Plus, Loader2 } from "lucide-react";

export function WorkspaceList() {
  const { workspaces, loading } = useWorkspace();

  if (loading) {
    return (
      <div className="flex flex-col justify-center items-center py-24 gap-3">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-xs text-muted-foreground">Loading workspaces...</p>
      </div>
    );
  }

  if (workspaces.length === 0) {
    return (
      <div className="text-center py-20 px-4 border border-dashed border-border rounded-2xl bg-card/60">
        <div className="mx-auto w-12 h-12 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center text-primary mb-4">
          <Briefcase className="h-6 w-6" />
        </div>
        <h3 className="text-lg font-semibold text-foreground">No workspaces yet</h3>
        <p className="text-sm text-muted-foreground max-w-sm mx-auto mt-1.5 mb-6 leading-relaxed">
          Create your first workspace to organize Kanban tasks, collaborate in real time, and track AI telemetry.
        </p>
        <CreateWorkspaceDialog
          trigger={
            <Button className="gap-2">
              <Plus className="h-4 w-4" />
              Create First Workspace
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
      {workspaces.map((ws) => (
        <Card
          key={ws.id}
          className="relative overflow-hidden border-border/90 bg-card hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md transition-all duration-150 flex flex-col justify-between group"
        >
          <div className="h-1 w-full bg-gradient-to-r from-primary/60 via-primary/25 to-transparent opacity-70 group-hover:opacity-100 transition-opacity" />
          <CardHeader className="space-y-2.5 pt-5">
            <div className="flex items-center justify-between gap-2">
              <Badge variant={ws.role === "OWNER" ? "default" : ws.role === "ADMIN" ? "secondary" : "outline"}>
                {ws.role || "MEMBER"}
              </Badge>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatDate(ws.createdAt)}
              </span>
            </div>
            <CardTitle className="text-lg font-semibold group-hover:text-primary transition-colors">
              {ws.name}
            </CardTitle>
            <CardDescription className="line-clamp-2 min-h-[2.5rem]">
              {ws.description || "No description provided."}
            </CardDescription>
          </CardHeader>
          <CardFooter className="pt-0">
            <Button
              asChild
              variant="outline"
              className="w-full justify-between group-hover:border-primary/50 group-hover:bg-primary/5"
            >
              <Link href={`/workspaces/${ws.id}`}>
                <span>Open Task Board</span>
                <ArrowRight className="h-4 w-4 ml-2 text-muted-foreground group-hover:text-primary group-hover:translate-x-1 transition-all" />
              </Link>
            </Button>
          </CardFooter>
        </Card>
      ))}
    </div>
  );
}
