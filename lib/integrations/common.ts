export function withTimeout(milliseconds = 8000): AbortSignal {
  return AbortSignal.timeout(milliseconds);
}

export function todayCompact(): string {
  return new Date().toISOString().slice(0, 10).replaceAll("-", "");
}

export function daysAgoCompact(days: number): string {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10).replaceAll("-", "");
}

export type DataModeOverride = "fixture" | "live";
export type DataMode = DataModeOverride | "hybrid";

export function dataMode(override?: DataModeOverride): DataMode {
  if (override) return override;
  const value = process.env.ALLERGEN_DATA_MODE;
  return value === "live" || value === "fixture" ? value : "hybrid";
}
