import { calculateSessionDurationSeconds } from "./duration";
import type { ConditioningPrescription, TrainingSession } from "./types";

export const COACH_MAX_MINUTES = 60;
export const COACH_MAX_SECONDS = COACH_MAX_MINUTES * 60;
export const COACH_COOLDOWN_MINUTES = 5;
export const COACH_WINDOW_DAYS = 28;
export const TIME_DOMAINS = [
  "sprint",
  "short",
  "medium",
  "long",
  "extended",
] as const;
export type TimeDomain = (typeof TIME_DOMAINS)[number];

// Duration categories describe the intended effort, not an energy-system diagnosis.
export function classifyTimeDomain(seconds: number): TimeDomain | null {
  if (!Number.isFinite(seconds) || seconds < 60 || seconds > 50 * 60) {
    return null;
  }
  if (seconds < 5 * 60) return "sprint";
  if (seconds < 10 * 60) return "short";
  if (seconds < 20 * 60) return "medium";
  if (seconds < 35 * 60) return "long";
  return "extended";
}

// Intervals are classified by work-bout length, not work plus recovery.
export function plannedTimeDomain(
  conditioning: ConditioningPrescription | null,
): TimeDomain | null {
  if (!conditioning) return null;
  if (conditioning.format === "intervals") {
    return classifyTimeDomain(conditioning.workSeconds ?? NaN);
  }
  if (conditioning.format === "for_time") {
    const min = conditioning.targetDurationMin;
    const max = conditioning.targetDurationMax;
    if (min == null || max == null || min > max) return null;
    const lower = classifyTimeDomain(min * 60);
    return lower === classifyTimeDomain(max * 60) ? lower : null;
  }
  return classifyTimeDomain((conditioning.durationMinutes ?? NaN) * 60);
}

export interface ConditioningExposure {
  id: string;
  // Actual completion timestamp, not the scheduled date.
  completedAt: string;
  activeSeconds: number | null;
}

// Accept only measured completed work. Box and app workouts share this contract.
export function timeDomainCoverage(
  exposures: readonly ConditioningExposure[],
  asOf: string,
): Record<TimeDomain, number> {
  const end = Date.parse(asOf);
  if (!Number.isFinite(end)) throw new Error("INVALID_COVERAGE_DATE");
  const start = end - COACH_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const counts: Record<TimeDomain, number> = {
    sprint: 0,
    short: 0,
    medium: 0,
    long: 0,
    extended: 0,
  };
  const counted = new Set<string>();
  for (const exposure of exposures) {
    const completed = Date.parse(exposure.completedAt);
    if (
      !Number.isFinite(completed) ||
      completed <= start ||
      completed > end ||
      counted.has(exposure.id)
    ) {
      continue;
    }
    const domain = classifyTimeDomain(exposure.activeSeconds ?? NaN);
    if (!domain) continue;
    counts[domain] += 1;
    counted.add(exposure.id);
  }
  return counts;
}

// Budget the full clock, not the predicted finish time of a capped workout.
export function conditioningClockMinutes(
  conditioning: ConditioningPrescription | null,
): number {
  if (!conditioning) return 0;
  const intervalMinutes =
    conditioning.format === "intervals" &&
    conditioning.rounds != null &&
    conditioning.workSeconds != null &&
    conditioning.restSeconds != null
      ? (conditioning.rounds * conditioning.workSeconds +
          Math.max(0, conditioning.rounds - 1) * conditioning.restSeconds) /
        60
      : 0;
  return Math.max(
    conditioning.estimatedDurationMinutes,
    conditioning.durationMinutes ?? 0,
    conditioning.timeCapMinutes ?? 0,
    intervalMinutes,
  );
}

// Do not use the rounded display estimate for a hard limit.
export function coachSessionSeconds(session: TrainingSession): number {
  const conditioning = session.conditioning;
  return calculateSessionDurationSeconds({
    exercises: session.exercises,
    conditioning: conditioning
      ? {
          ...conditioning,
          estimatedDurationMinutes: conditioningClockMinutes(conditioning),
        }
      : null,
    equipmentTransitions: session.equipmentTransitions,
    warmupMinutes: session.warmup.durationMinutes,
    cooldownMinutes: COACH_COOLDOWN_MINUTES,
  });
}

export function coachSessionMinutes(session: TrainingSession): number {
  return Math.ceil(coachSessionSeconds(session) / 60);
}

export function coachSessionFits(session: TrainingSession): boolean {
  const seconds = coachSessionSeconds(session);
  return Number.isFinite(seconds) && seconds <= COACH_MAX_SECONDS;
}
