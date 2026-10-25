import type { MatchDecision, SpeakerLock } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import { LOCK_AFTER } from "#constants";
import { advanceLock, assignSession, INITIAL_LOCK } from "./session.ts";

const accept = (personId: string, score = 0.9): MatchDecision => ({
  kind: "accept",
  personId,
  score,
  runnerUp: 0.1,
});

const suggest = (personId: string): MatchDecision => ({
  kind: "suggest",
  personId,
  score: 0.55,
  runnerUp: 0.1,
});

const UNKNOWN: MatchDecision = { kind: "unknown", bestScore: 0.2 };

const repeat = (decision: MatchDecision, times: number) =>
  Array.from({ length: times }, () => decision);

const run = (decisions: ReadonlyArray<MatchDecision>, from: SpeakerLock = INITIAL_LOCK) =>
  decisions.reduce(advanceLock, from);

const LOCKED_ON_A = run(repeat(accept("a"), LOCK_AFTER));

describe("advanceLock", () => {
  it("starts unlocked with no person", () => {
    expect(INITIAL_LOCK).toEqual({
      personId: null,
      locked: false,
      streakPersonId: null,
      streak: 0,
    });
  });

  it("follows a single accept without locking", () => {
    expect(run([accept("a")])).toEqual({
      personId: "a",
      locked: false,
      streakPersonId: "a",
      streak: 1,
    });
  });

  it("locks after LOCK_AFTER agreeing accepts", () => {
    expect(LOCKED_ON_A).toMatchObject({ personId: "a", locked: true, streak: LOCK_AFTER });
  });

  it("does not lock when a suggest or unknown breaks the streak", () => {
    expect(run([accept("a"), suggest("a"), accept("a")])).toMatchObject({
      personId: "a",
      locked: false,
      streak: 1,
    });

    expect(run([accept("a"), UNKNOWN, accept("a")])).toMatchObject({ locked: false, streak: 1 });
  });

  it("follows the latest accept while unlocked", () => {
    expect(run([accept("a"), accept("b")])).toMatchObject({
      personId: "b",
      locked: false,
      streakPersonId: "b",
      streak: 1,
    });
  });

  it("keeps a locked speaker through fewer than LOCK_AFTER accepts for someone else", () => {
    expect(run(repeat(accept("b"), LOCK_AFTER - 1), LOCKED_ON_A)).toMatchObject({
      personId: "a",
      locked: true,
      streakPersonId: "b",
    });
  });

  it("flips a locked speaker after LOCK_AFTER consecutive accepts for someone else", () => {
    expect(run(repeat(accept("b"), LOCK_AFTER), LOCKED_ON_A)).toMatchObject({
      personId: "b",
      locked: true,
    });
  });

  it("resets the challenger streak when the locked person is accepted again", () => {
    expect(run([accept("b"), accept("a"), accept("b")], LOCKED_ON_A)).toMatchObject({
      personId: "a",
      locked: true,
      streakPersonId: "b",
      streak: 1,
    });
  });

  it("resets the challenger streak on a suggest or unknown", () => {
    expect(run([accept("b"), UNKNOWN, accept("b")], LOCKED_ON_A)).toMatchObject({
      personId: "a",
      locked: true,
    });
  });

  it("never unlocks on suggest or unknown decisions", () => {
    const decisions = [...repeat(suggest("b"), 5), ...repeat(UNKNOWN, 5)];

    expect(run(decisions, LOCKED_ON_A)).toEqual({
      personId: "a",
      locked: true,
      streakPersonId: null,
      streak: 0,
    });
  });
});

describe("assignSession", () => {
  it("keeps accept for the higher score and degrades the other to suggest", () => {
    const assigned = assignSession([
      { speakerKey: "voice:1", decision: accept("a", 0.8) },
      { speakerKey: "voice:2", decision: accept("a", 0.9) },
    ]);

    expect(assigned.get("voice:2")).toEqual(accept("a", 0.9));
    expect(assigned.get("voice:1")).toEqual({
      kind: "suggest",
      personId: "a",
      score: 0.8,
      runnerUp: 0.1,
    });
  });

  it("breaks score ties by speaker key", () => {
    const assigned = assignSession([
      { speakerKey: "voice:b", decision: accept("a") },
      { speakerKey: "voice:a", decision: accept("a") },
    ]);

    expect(assigned.get("voice:a")?.kind).toBe("accept");
    expect(assigned.get("voice:b")?.kind).toBe("suggest");
  });

  it("keeps only the best of three voices claiming one person", () => {
    const assigned = assignSession([
      { speakerKey: "voice:1", decision: accept("a", 0.7) },
      { speakerKey: "voice:2", decision: accept("a", 0.95) },
      { speakerKey: "voice:3", decision: accept("a", 0.8) },
    ]);

    expect([...assigned.values()].map((decision) => decision.kind)).toEqual([
      "suggest",
      "accept",
      "suggest",
    ]);
  });

  it("leaves accepts for different people, suggests and unknowns alone", () => {
    const inputs = [
      { speakerKey: "voice:1", decision: accept("a") },
      { speakerKey: "voice:2", decision: accept("b") },
      { speakerKey: "voice:3", decision: suggest("a") },
      { speakerKey: "voice:4", decision: UNKNOWN },
    ];

    expect([...assignSession(inputs).entries()]).toEqual(
      inputs.map(({ speakerKey, decision }) => [speakerKey, decision]),
    );
  });
});
