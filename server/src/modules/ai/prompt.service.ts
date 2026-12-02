import fs from "fs";
import path from "path";

export interface PromptInterpolationParams {
  rawPrompt: string;
  userTimezone?: string;
  currentDate?: string;
  [key: string]: string | undefined;
}

export interface PromptComponents {
  systemInstruction: string;
  userContent: string;
}

/**
 * Safely sanitizes untrusted user input by escaping XML delimiter tags
 * so that injected closing tags cannot prematurely terminate the untrusted boundary.
 */
export function sanitizePromptInput(input: string): string {
  if (!input) return "";
  return input
    .replace(/<\/user_untrusted_input>/gi, "&lt;/user_untrusted_input&gt;")
    .replace(/<user_untrusted_input>/gi, "&lt;user_untrusted_input&gt;");
}

export class PromptService {
  private static templateCache: Map<string, string> = new Map();

  /**
   * Loads a prompt template by filename (e.g. "v1_smart_capture.txt")
   */
  public static loadTemplate(templateName: string): string {
    if (this.templateCache.has(templateName)) {
      return this.templateCache.get(templateName)!;
    }

    // Attempt resolution from multiple candidate locations
    const candidatePaths = [
      path.resolve(__dirname, "../../../prompts", templateName),
      path.resolve(process.cwd(), "server/prompts", templateName),
      path.resolve(process.cwd(), "prompts", templateName),
    ];

    let content: string | null = null;
    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        content = fs.readFileSync(p, "utf-8");
        break;
      }
    }

    if (!content) {
      throw new Error(`Prompt template not found: ${templateName}`);
    }

    this.templateCache.set(templateName, content);
    return content;
  }

  /**
   * Interpolates placeholder tokens (e.g. {{rawPrompt}}) with parameter values
   */
  public static interpolate(template: string, params: PromptInterpolationParams): string {
    let result = template;
    for (const [key, value] of Object.entries(params)) {
      const token = new RegExp(`\\{\\{${key}\\}\\}`, "g");
      const safeVal =
        key === "rawPrompt" && typeof value === "string"
          ? sanitizePromptInput(value)
          : value ?? "";
      result = result.replace(token, safeVal);
    }
    return result;
  }

  /**
   * Separates trusted system instructions from untrusted user content using the
   * '---USER_CONTENT---' delimiter.
   * System instructions contain instructions, rules, and security constraints.
   * User content contains context parameters and sanitized user input wrapped in <user_untrusted_input>.
   */
  public static getPromptComponents(
    templateName: string,
    params: PromptInterpolationParams
  ): PromptComponents {
    const rawTemplate = this.loadTemplate(templateName);
    const parts = rawTemplate.split("---USER_CONTENT---");

    if (parts.length >= 2) {
      const systemPart = parts[0].trim();
      const userPart = parts.slice(1).join("---USER_CONTENT---").trim();
      return {
        systemInstruction: this.interpolate(systemPart, params),
        userContent: this.interpolate(userPart, params),
      };
    }

    // Fallback if template does not contain delimiter
    return {
      systemInstruction: "",
      userContent: this.interpolate(rawTemplate, params),
    };
  }

  /**
   * Convenience method to load and interpolate in a single call.
   * Strips the internal '---USER_CONTENT---' delimiter for single-string consumers.
   */
  public static getPrompt(templateName: string, params: PromptInterpolationParams): string {
    const rawTemplate = this.loadTemplate(templateName);
    const cleanedTemplate = rawTemplate.replace(/\n*---USER_CONTENT---\n*/g, "\n\n");
    return this.interpolate(cleanedTemplate, params);
  }

  /**
   * Clears template cache (for testing)
   */
  public static clearCache(): void {
    this.templateCache.clear();
  }
}
