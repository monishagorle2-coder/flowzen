import { TaskPriority, TaskStatus } from "@prisma/client";
import {
  AITaskParseInput,
  AITaskSuggestion,
  AITaskSuggestionSchema,
  AISubtask,
  AIDecomposeInput,
} from "./ai.types";

/**
 * Strict calendar date validation with leap year and month boundary verification.
 * Disallows silent rollover (e.g. Feb 29 on non-leap years, Nov 31).
 */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Strict IANA timezone validation.
 * Returns true only if the string is a recognized IANA timezone identifier.
 */
export function isValidIanaTimezone(timeZone: unknown): timeZone is string {
  if (!timeZone || typeof timeZone !== "string" || timeZone.trim().length === 0) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: timeZone.trim() });
    return true;
  } catch {
    return false;
  }
}

export type EndOfDayResolutionResult =
  | { success: true; isoString: string }
  | {
      success: false;
      error:
        | "INVALID_CALENDAR_DATE"
        | "INVALID_TIMEZONE"
        | "END_OF_DAY_CONVERSION_FAILED";
    };

/**
 * Converts a validated calendar date to its exact end-of-day (23:59:59.999) UTC timestamp
 * for a validated IANA timezone.
 * Rejects invalid timezones with an explicit error instead of silently falling back to UTC.
 */
export function resolveEndOfDayToUtc(
  year: number,
  month: number,
  day: number,
  timeZone: unknown
): EndOfDayResolutionResult {
  // 1. Strict calendar date validation
  if (!isValidCalendarDate(year, month, day)) {
    return { success: false, error: "INVALID_CALENDAR_DATE" };
  }

  // 2. Strict IANA timezone validation (no silent fallback to UTC)
  if (!isValidIanaTimezone(timeZone)) {
    return { success: false, error: "INVALID_TIMEZONE" };
  }

  const cleanTimezone = timeZone.trim();
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: cleanTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const getLocalParts = (instant: Date) => {
    const parts = dtf.formatToParts(instant);
    const getP = (type: string) =>
      parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
    const y = getP("year");
    const m = getP("month");
    const d = getP("day");
    let h = getP("hour");
    if (h === 24) h = 0;
    const min = getP("minute");
    const s = getP("second");
    return { y, m, d, h, min, s };
  };

  const getLocalMs = (instant: Date) => {
    const p = getLocalParts(instant);
    return Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s, instant.getUTCMilliseconds());
  };

  const targetLocalMs = Date.UTC(year, month - 1, day, 23, 59, 59, 999);

  // Step 1: Initial estimate
  const u0 = new Date(targetLocalMs);
  const offset0 = getLocalMs(u0) - targetLocalMs;

  // Step 2: Sample exact local offset at candidate instant (bridges across any DST transition)
  const u1 = new Date(targetLocalMs - offset0);
  const offset1 = getLocalMs(u1) - u1.getTime();
  const uFinal = new Date(targetLocalMs - offset1);

  // Step 3: Exact round-trip verification
  const pFinal = getLocalParts(uFinal);
  if (
    pFinal.y !== year ||
    pFinal.m !== month ||
    pFinal.d !== day ||
    pFinal.h !== 23 ||
    pFinal.min !== 59 ||
    pFinal.s !== 59 ||
    uFinal.getUTCMilliseconds() !== 999
  ) {
    return { success: false, error: "END_OF_DAY_CONVERSION_FAILED" };
  }

  return { success: true, isoString: uFinal.toISOString() };
}

/**
 * Deterministic rule-based parser that executes 100% offline without remote AI.
 */
export class DeterministicParser {
  /**
   * Parses freeform user prompt into a structured task suggestion.
   */
  public parse(input: AITaskParseInput): AITaskSuggestion {
    const raw = (input.rawPrompt || "").trim();
    if (!raw) {
      throw new Error("Prompt cannot be empty");
    }

    // 1. Resolve Priority
    const priority = this.extractPriority(raw);

    // 2. Resolve Due Date
    const dueDate = this.extractDueDate(raw, input.userTimezone, input.referenceDate);

    // 3. Extract Subtasks
    const subtasks = this.extractSubtasks(raw);

    // 4. Extract and Clean Title & Description
    const { title, description } = this.extractTitleAndDescription(raw);

    const suggestion: AITaskSuggestion = {
      title,
      description,
      priority,
      status: TaskStatus.TODO,
      dueDate,
      subtasks,
    };

    return AITaskSuggestionSchema.parse(suggestion);
  }

  /**
   * Two-step deterministic decomposition:
   * Step 1: Extract explicit steps from title + description (numbered, bulleted, or labeled clauses).
   *         Preserves only explicit steps if found (1 to 8), tagged mode: "explicit".
   * Step 2: If 0 explicit steps are found, generate 3-4 standard milestone steps based on
   *         domain keywords (feature, bug, design, general), tagged mode: "heuristic".
   */
  public decompose(input: AIDecomposeInput): {
    subtasks: AISubtask[];
    mode: "explicit" | "heuristic";
  } {
    const combinedText = [input.title || "", input.description || ""]
      .filter(Boolean)
      .join("\n");
    if (!combinedText.trim()) {
      throw new Error("Task title cannot be empty");
    }

    // Step 1: Explicit extraction
    const rawExplicit = this.extractSubtasks(combinedText);

    // Deduplicate case-insensitively while preserving order
    const seenTitles = new Set<string>();
    const explicitSubtasks: AISubtask[] = [];
    for (const st of rawExplicit) {
      const normalized = st.title.toLowerCase().trim();
      if (normalized.length > 0 && !seenTitles.has(normalized)) {
        seenTitles.add(normalized);
        explicitSubtasks.push({
          id: `subtask-${explicitSubtasks.length + 1}`,
          title: st.title.trim().slice(0, 160),
          completed: false,
        });
      }
      if (explicitSubtasks.length >= 8) break;
    }

    if (explicitSubtasks.length > 0) {
      return {
        subtasks: explicitSubtasks,
        mode: "explicit",
      };
    }

    // Step 2: Heuristic templating (only if 0 explicit steps found)
    const lower = combinedText.toLowerCase();
    let templateSteps: string[];

    if (
      /\b(bug|fix|defect|crash|error|issue|broken|reproduce|failing)\b/i.test(
        lower
      )
    ) {
      templateSteps = [
        "Reproduce issue and verify logs",
        "Identify root cause and write regression test",
        "Implement fix and run test suite",
        "Deploy patch and verify in production",
      ];
    } else if (
      /\b(design|ui|ux|mockup|layout|styling|css|theme|tailwind|component)\b/i.test(
        lower
      )
    ) {
      templateSteps = [
        "Review wireframes and design system requirements",
        "Implement UI components and layout styling",
        "Verify responsiveness across desktop and mobile",
        "Conduct visual review and design alignment",
      ];
    } else if (
      /\b(feature|implement|build|create|add|api|endpoint|backend|service|database|prisma)\b/i.test(
        lower
      )
    ) {
      templateSteps = [
        "Define technical requirements and architecture",
        "Implement core functionality and data models",
        "Write unit and integration tests",
        "Review code and deploy changes",
      ];
    } else {
      templateSteps = [
        "Gather requirements and define scope",
        "Execute core implementation steps",
        "Verify deliverables against criteria",
        "Finalize documentation and wrap up",
      ];
    }

    const heuristicSubtasks: AISubtask[] = templateSteps.map((title, idx) => ({
      id: `subtask-${idx + 1}`,
      title: title.slice(0, 160),
      completed: false,
    }));

    return {
      subtasks: heuristicSubtasks,
      mode: "heuristic",
    };
  }

  private extractPriority(text: string): TaskPriority {
    const lower = text.toLowerCase();
    if (
      /\b(urgent|critical|p0|asap|important)\b/i.test(lower) ||
      /\b(high priority)\b/i.test(lower)
    ) {
      return TaskPriority.HIGH;
    }
    if (
      /\b(low priority|someday|minor|p3)\b/i.test(lower)
    ) {
      return TaskPriority.LOW;
    }
    return TaskPriority.MEDIUM;
  }

  private extractDueDate(
    text: string,
    timeZone?: string,
    refDateIso?: string
  ): string | null {
    // If timezone is invalid, reject without guessing
    if (!timeZone || !isValidIanaTimezone(timeZone)) {
      return null;
    }

    const lower = text.toLowerCase();
    const ref = refDateIso ? new Date(refDateIso) : new Date();
    if (isNaN(ref.getTime())) {
      return null;
    }

    // Extract reference date in the user's timezone
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: timeZone.trim(),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    const parts = dtf.formatToParts(ref);
    const getP = (type: string) =>
      parseInt(parts.find((p) => p.type === type)?.value || "0", 10);
    const refYear = getP("year");
    const refMonth = getP("month");
    const refDay = getP("day");

    // Match explicit date format YYYY-MM-DD
    const explicitMatch = text.match(/\b(20\d{2})-(\d{2})-(\d{2})\b/);
    if (explicitMatch) {
      const y = parseInt(explicitMatch[1], 10);
      const m = parseInt(explicitMatch[2], 10);
      const d = parseInt(explicitMatch[3], 10);
      const res = resolveEndOfDayToUtc(y, m, d, timeZone);
      return res.success ? res.isoString : null;
    }

    // Match "today"
    if (/\b(today|by today|end of day)\b/i.test(lower)) {
      const res = resolveEndOfDayToUtc(refYear, refMonth, refDay, timeZone);
      return res.success ? res.isoString : null;
    }

    // Match "tomorrow"
    if (/\b(tomorrow|by tomorrow)\b/i.test(lower)) {
      const tomorrow = new Date(Date.UTC(refYear, refMonth - 1, refDay + 1));
      const res = resolveEndOfDayToUtc(
        tomorrow.getUTCFullYear(),
        tomorrow.getUTCMonth() + 1,
        tomorrow.getUTCDate(),
        timeZone
      );
      return res.success ? res.isoString : null;
    }

    // Match "day after tomorrow"
    if (/\b(day after tomorrow)\b/i.test(lower)) {
      const dayAfter = new Date(Date.UTC(refYear, refMonth - 1, refDay + 2));
      const res = resolveEndOfDayToUtc(
        dayAfter.getUTCFullYear(),
        dayAfter.getUTCMonth() + 1,
        dayAfter.getUTCDate(),
        timeZone
      );
      return res.success ? res.isoString : null;
    }

    // Match "in N days"
    const inDaysMatch = lower.match(/\bin\s+(\d+)\s+days?\b/i);
    if (inDaysMatch) {
      const daysToAdd = parseInt(inDaysMatch[1], 10);
      if (daysToAdd >= 0 && daysToAdd <= 365) {
        const target = new Date(Date.UTC(refYear, refMonth - 1, refDay + daysToAdd));
        const res = resolveEndOfDayToUtc(
          target.getUTCFullYear(),
          target.getUTCMonth() + 1,
          target.getUTCDate(),
          timeZone
        );
        return res.success ? res.isoString : null;
      }
    }

    // Match "next <weekday>" or "by <weekday>"
    const weekdays = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];
    const weekdayMatch = lower.match(/\b(next|by|this)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/i);
    if (weekdayMatch) {
      const targetDayName = weekdayMatch[2].toLowerCase();
      const targetDayIndex = weekdays.indexOf(targetDayName);
      if (targetDayIndex !== -1) {
        // Calculate current day index
        const currentUtc = new Date(Date.UTC(refYear, refMonth - 1, refDay));
        const currentDayIndex = currentUtc.getUTCDay();
        let daysAhead = targetDayIndex - currentDayIndex;
        if (daysAhead <= 0) {
          daysAhead += 7;
        }
        const target = new Date(Date.UTC(refYear, refMonth - 1, refDay + daysAhead));
        const res = resolveEndOfDayToUtc(
          target.getUTCFullYear(),
          target.getUTCMonth() + 1,
          target.getUTCDate(),
          timeZone
        );
        return res.success ? res.isoString : null;
      }
    }

    // No confident date match found
    return null;
  }

  private extractSubtasks(text: string): AISubtask[] {
    const subtasks: AISubtask[] = [];
    const lines = text.split(/[\r\n]+/);

    for (const line of lines) {
      const trimmed = line.trim();
      // Match bullet points: "-", "*", "1.", "1)", etc.
      const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/) || trimmed.match(/^\d+[\.\)]\s+(.+)$/);
      if (bulletMatch) {
        const itemText = bulletMatch[1].trim();
        if (itemText.length > 0 && subtasks.length < 8) {
          subtasks.push({
            id: `subtask-${subtasks.length + 1}`,
            title: itemText.slice(0, 160),
            completed: false,
          });
        }
      }
    }

    // If no bulleted lines were found, inspect inline "then", "and then", or "steps:"
    if (subtasks.length === 0) {
      const stepsMatch = text.match(/(?:steps|subtasks|tasks|todo):\s*(.+)$/i);
      if (stepsMatch) {
        const parts = stepsMatch[1].split(/,|;|\band then\b|\bthen\b/i);
        for (const p of parts) {
          const item = p.trim().replace(/^[-*•\d\.\)]\s*/, "");
          if (item.length > 0 && subtasks.length < 8) {
            subtasks.push({
              id: `subtask-${subtasks.length + 1}`,
              title: item.slice(0, 160),
              completed: false,
            });
          }
        }
      }
    }

    return subtasks;
  }

  private extractTitleAndDescription(text: string): {
    title: string;
    description: string | null;
  } {
    // If multi-line, take first non-empty line as title candidate
    const lines = text.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);
    let titleCandidate = lines[0] || text.trim();

    // Clean common prefixes like "Task:", "Create task:", "TODO:"
    titleCandidate = titleCandidate.replace(/^(task|create task|todo|add task|please):\s*/i, "");

    // Strip leading date/priority keywords if they are isolated
    titleCandidate = titleCandidate.replace(/\b(urgent|asap|high priority|low priority)\b/gi, "");
    titleCandidate = titleCandidate.replace(/\b(by\s+(today|tomorrow|friday|monday|tuesday|wednesday|thursday|saturday|sunday))\b/gi, "");
    titleCandidate = titleCandidate.replace(/\b(today|tomorrow|in\s+\d+\s+days)\b/gi, "");

    // Clean extra punctuation and spaces
    titleCandidate = titleCandidate.replace(/^[,\-\:\s]+|[,\-\:\s]+$/g, "").trim();

    if (!titleCandidate) {
      titleCandidate = text.slice(0, 200).trim();
    }
    const title = titleCandidate.slice(0, 200);

    // If multiple lines exist and weren't subtasks, use remainder as description
    let description: string | null = null;
    if (lines.length > 1) {
      const remainder = lines
        .slice(1)
        .filter((l) => !/^[-*•\d\.\)]\s+/.test(l))
        .join("\n")
        .trim();
      if (remainder.length > 0) {
        description = remainder.slice(0, 2000);
      }
    }

    return { title, description };
  }
}
