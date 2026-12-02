"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  isValidThemePreference,
  ResolvedTheme,
  THEME_STORAGE_KEY,
  ThemePreference,
} from "@/lib/theme";

export type { ThemePreference, ResolvedTheme };
export { THEME_STORAGE_KEY };

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setTheme: (theme: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined") return "dark";
  return window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

function applyThemeToDocument(resolved: ResolvedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>("system");
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>("dark");
  const initializedRef = useRef(false);

  useEffect(() => {
    let initial: ThemePreference = "system";
    try {
      const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (isValidThemePreference(stored)) {
        initial = stored;
      }
    } catch {
      // Ignore storage access failures in restricted environments
    }

    const nextResolved = initial === "system" ? getSystemTheme() : initial;
    initializedRef.current = true;
    setThemeState(initial);
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved);
  }, []);

  useEffect(() => {
    if (!initializedRef.current) return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const syncTheme = () => {
      const nextResolved = theme === "system" ? getSystemTheme() : theme;
      setResolvedTheme(nextResolved);
      applyThemeToDocument(nextResolved);
    };

    syncTheme();

    const handleMediaChange = () => {
      if (theme === "system") {
        syncTheme();
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === THEME_STORAGE_KEY) {
        const nextPref: ThemePreference = isValidThemePreference(e.newValue)
          ? e.newValue
          : "system";
        setThemeState(nextPref);
      }
    };

    mediaQuery.addEventListener("change", handleMediaChange);
    window.addEventListener("storage", handleStorage);
    return () => {
      mediaQuery.removeEventListener("change", handleMediaChange);
      window.removeEventListener("storage", handleStorage);
    };
  }, [theme]);

  const setTheme = useCallback((nextTheme: ThemePreference) => {
    initializedRef.current = true;
    setThemeState(nextTheme);
    const nextResolved = nextTheme === "system" ? getSystemTheme() : nextTheme;
    setResolvedTheme(nextResolved);
    applyThemeToDocument(nextResolved);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Ignore storage write errors cleanly
    }
  }, []);

  const value = useMemo(
    () => ({
      theme,
      resolvedTheme,
      setTheme,
    }),
    [theme, resolvedTheme, setTheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}
