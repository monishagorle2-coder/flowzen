"use client";

import React, { useEffect, useRef, useState } from "react";
import { Check, Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ThemePreference, useTheme } from "./theme-provider";

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  description: string;
  Icon: React.ComponentType<{ className?: string }>;
}[] = [
  {
    value: "light",
    label: "Light",
    description: "Crisp daylight surfaces",
    Icon: Sun,
  },
  {
    value: "dark",
    label: "Dark",
    description: "Low-glare obsidian",
    Icon: Moon,
  },
  {
    value: "system",
    label: "System",
    description: "Match OS preference",
    Icon: Monitor,
  },
];

export function ThemeToggle() {
  const { theme, resolvedTheme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
      }
    };

    const handlePointerDown = (e: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handlePointerDown);
    };
  }, [open]);

  const ActiveIcon = resolvedTheme === "dark" ? Moon : Sun;
  const activeLabel =
    theme === "system"
      ? `System (${resolvedTheme === "dark" ? "Dark" : "Light"})`
      : theme === "dark"
      ? "Dark"
      : "Light";

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={`Change theme (current: ${activeLabel})`}
        aria-expanded={open}
        aria-haspopup="menu"
        title={`Theme: ${activeLabel}`}
        className="h-8 w-8 rounded-lg border-border/80 bg-card text-foreground shadow-xs hover:bg-accent"
      >
        <ActiveIcon className="h-4 w-4 text-primary transition-transform duration-200" />
        <span className="sr-only">Toggle theme</span>
      </Button>

      {open && (
        <div
          role="menu"
          aria-label="Select theme mode"
          className="flowzen-menu-animate absolute right-0 top-full mt-2 w-48 rounded-xl border border-border bg-card p-1.5 shadow-lg z-50"
        >
          <div className="px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Appearance
          </div>
          <div className="space-y-0.5">
            {THEME_OPTIONS.map((option) => {
              const Icon = option.Icon;
              const selected = theme === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={selected}
                  onClick={() => {
                    setTheme(option.value);
                    setOpen(false);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    selected
                      ? "bg-primary/10 text-foreground font-medium"
                      : "text-foreground/85 hover:bg-accent hover:text-accent-foreground"
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        selected ? "text-primary" : "text-muted-foreground"
                      }`}
                    />
                    <span className="flex flex-col min-w-0">
                      <span className="text-xs leading-tight">{option.label}</span>
                      <span className="text-[10px] text-muted-foreground leading-tight">
                        {option.description}
                      </span>
                    </span>
                  </span>
                  {selected && (
                    <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
