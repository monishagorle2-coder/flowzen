import React from "react";
import { ThemeToggle } from "@/components/theme/theme-toggle";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col justify-center items-center px-4 py-12 bg-background relative overflow-hidden">
      <div className="absolute top-4 right-4 z-20">
        <ThemeToggle />
      </div>
      {/* Subtle radial ambient highlight */}
      <div className="absolute top-[-18%] left-1/2 -translate-x-1/2 w-[560px] h-[560px] bg-primary/[0.08] dark:bg-primary/[0.12] rounded-full blur-[120px] pointer-events-none" />
      <div className="mb-7 text-center relative z-10">
        <h1 className="text-3xl font-extrabold tracking-tight text-foreground flex items-center justify-center gap-2.5">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground text-xl font-black shadow-sm shadow-primary/30">
            F
          </span>
          <span>Flowzen</span>
        </h1>
        <p className="text-sm text-muted-foreground mt-2">
          Work together. Move forward.
        </p>
      </div>
      <div className="w-full max-w-md relative z-10">{children}</div>
    </div>
  );
}
