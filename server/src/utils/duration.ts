/**
 * Parses duration strings like "60s", "15m", "24h", "7d" into milliseconds.
 * Supported units: s (seconds), m (minutes), h (hours), d (days).
 */
export function parseDurationToMs(duration: string): number {
  if (typeof duration !== "string") {
    throw new Error("Duration must be a string");
  }

  const trimmed = duration.trim();
  const match = trimmed.match(/^(\d+)([smhd])$/);

  if (!match) {
    throw new Error(
      `Invalid duration format: "${duration}". Supported units are s, m, h, d (e.g. "60s", "15m", "24h", "7d").`
    );
  }

  const value = parseInt(match[1], 10);
  const unit = match[2];

  if (value <= 0) {
    throw new Error(`Duration must be greater than zero: "${duration}"`);
  }

  switch (unit) {
    case "s":
      return value * 1000;
    case "m":
      return value * 60 * 1000;
    case "h":
      return value * 60 * 60 * 1000;
    case "d":
      return value * 24 * 60 * 60 * 1000;
    default:
      throw new Error(`Unsupported duration unit: ${unit}`);
  }
}
