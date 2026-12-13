const test = require("node:test");
const assert = require("node:assert/strict");
const {
  classifyTimeDomain,
  plannedTimeDomain,
  timeDomainCoverage,
  conditioningClockMinutes,
  coachSessionMinutes,
  coachSessionSeconds,
  coachSessionFits,
} = require("../build/programming-v2.cjs");

test("coach domains have non-overlapping boundaries", () => {
  for (const [seconds, expected] of [
    [59, null],
    [60, "sprint"],
    [299, "sprint"],
    [300, "short"],
    [600, "medium"],
    [1200, "long"],
    [2100, "extended"],
    [3000, "extended"],
    [3001, null],
    [NaN, null],
  ]) {
    assert.equal(classifyTimeDomain(seconds), expected);
  }
});

test("interval stimulus differs from wall-clock budget", () => {
  const prescription = {
    format: "intervals",
    rounds: 5,
    workSeconds: 180,
    restSeconds: 120,
    durationMinutes: 15,
    estimatedDurationMinutes: 15,
    timeCapMinutes: null,
  };
  assert.equal(plannedTimeDomain(prescription), "sprint");
  assert.equal(conditioningClockMinutes(prescription), 23);
});

test("for-time sessions reserve the entire cap", () => {
  const prescription = {
    format: "for_time",
    targetDurationMin: 12,
    targetDurationMax: 16,
    timeCapMinutes: 20,
    estimatedDurationMinutes: 14,
  };
  assert.equal(plannedTimeDomain(prescription), "medium");
  assert.equal(conditioningClockMinutes(prescription), 20);
  assert.equal(
    plannedTimeDomain({ ...prescription, targetDurationMax: 20 }),
    null,
  );
});

test("coverage counts measured unique completions in the prior 28 days", () => {
  const asOf = "2026-12-10T12:00:00Z";
  const recent = { completedAt: "2026-12-09T12:00:00Z" };
  assert.deepEqual(
    timeDomainCoverage(
      [
        { ...recent, id: "app", activeSeconds: 240 },
        { ...recent, id: "app", activeSeconds: 240 },
        { ...recent, id: "box", activeSeconds: 2400 },
        { ...recent, id: "unknown", activeSeconds: null },
        { id: "old", completedAt: "2026-11-12T12:00:00Z", activeSeconds: 900 },
        {
          id: "future",
          completedAt: "2026-12-11T12:00:00Z",
          activeSeconds: 900,
        },
      ],
      asOf,
    ),
    { sprint: 1, short: 0, medium: 0, long: 0, extended: 1 },
  );
});

test("coach budget includes cooldown, full cap and equipment transitions", () => {
  const session = {
    exercises: [],
    warmup: { durationMinutes: 10 },
    equipmentTransitions: [{ estimatedMinutes: 5 }],
    conditioning: {
      format: "for_time",
      estimatedDurationMinutes: 30,
      timeCapMinutes: 40,
    },
    estimatedDurationMinutes: 45,
  };
  assert.equal(coachSessionMinutes(session), 60);
  assert.equal(
    coachSessionMinutes({
      ...session,
      conditioning: { ...session.conditioning, timeCapMinutes: 40.1 },
    }),
    61,
  );
});

test("the raw clock accepts 3,600 seconds and rejects 3,601", () => {
  const boundary = {
    exercises: [],
    warmup: { durationMinutes: 10 },
    equipmentTransitions: [{ estimatedMinutes: 5 }],
    conditioning: {
      format: "for_time",
      estimatedDurationMinutes: 30,
      timeCapMinutes: 40,
    },
    estimatedDurationMinutes: 45,
  };
  assert.equal(coachSessionSeconds(boundary), 3600);
  assert.equal(coachSessionFits(boundary), true);
  const overrun = {
    ...boundary,
    equipmentTransitions: [{ estimatedMinutes: 5 + 1 / 60 }],
  };
  assert.equal(coachSessionSeconds(overrun), 3601);
  assert.equal(coachSessionFits(overrun), false);
});
