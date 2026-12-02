"use client";

import React from "react";
import { Input } from "@/components/ui/input";
import { Search, Filter } from "lucide-react";

interface TaskFiltersProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
  priorityFilter: string;
  onPriorityChange: (priority: string) => void;
}

export function TaskFilters({
  searchQuery,
  onSearchChange,
  priorityFilter,
  onPriorityChange,
}: TaskFiltersProps) {
  return (
    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full sm:w-auto">
      <div className="relative min-w-0 sm:min-w-[210px]">
        <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          aria-label="Filter tasks"
          placeholder="Filter tasks..."
          className="pl-8 h-9 text-xs bg-card"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
        />
      </div>

      <div className="flex items-center gap-2">
        <Filter className="h-4 w-4 text-muted-foreground hidden sm:inline shrink-0" />
        <select
          aria-label="Filter tasks by priority"
          value={priorityFilter}
          onChange={(e) => onPriorityChange(e.target.value)}
          className="h-9 w-full sm:w-auto rounded-lg border border-input bg-card px-3 py-1 text-xs font-medium text-foreground shadow-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:border-primary/60"
        >
          <option value="ALL">All Priorities</option>
          <option value="HIGH">High Priority</option>
          <option value="MEDIUM">Medium Priority</option>
          <option value="LOW">Low Priority</option>
        </select>
      </div>
    </div>
  );
}
