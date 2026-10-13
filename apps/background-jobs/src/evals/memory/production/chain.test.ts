import type {
  MemoryMessageRole,
  MemoryModelInput,
  MemoryNewMessageSource,
  MemoryPriorMessageSource,
} from "@reintersect/agent-memory";
import type { ProductionTrace } from "#evals/memory/production/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import {
  chainProductionTraces,
  priorMatchesNew,
  tailMatches,
} from "#evals/memory/production/chain";
import { dropProductionReextractions } from "#evals/memory/production/reextractions";
import { EVIDENCE_LABEL } from "#memory/codingSession/source";

const MINUTE = 60_000;

const fromOf = (role: MemoryMessageRole) => (role === "person" ? "m1" : null);

const message = (
  handle: string,
  role: MemoryMessageRole,
  text: string,
): MemoryNewMessageSource => ({
  handle,
  from: fromOf(role),
  role,
  observedOn: "2026-10-01",
  context: false,
  evidenceFor: role === "tool" ? "repository" : null,
  repositoryHandle: role === "tool" ? "r1" : null,
  text,
  servingRequestOf: role === "person" ? null : "m1",
});

const priorOf = (source: MemoryNewMessageSource, index: number): MemoryPriorMessageSource => ({
  handle: `p${index + 1}`,
  from: source.from,
  role: source.role,
  observedOn: source.observedOn,
  text: source.text.length > 400 ? `${source.text.slice(0, 400)} [truncated]` : source.text,
});

const input = (
  priors: ReadonlyArray<MemoryPriorMessageSource>,
  fresh: ReadonlyArray<MemoryNewMessageSource>,
  branch = "main",
): MemoryModelInput => ({
  mode: { personalExtraction: false, sourceKind: "coding_session" },
  currentDate: "2026-10-01",
  workspace: { name: "Acme", profile: null },
  people: [{ handle: "m1", name: "Ada Owner", isOwner: true }],
  peopleProfiles: [],
  members: [],
  circles: [],
  repositories: [
    { handle: "r1", label: "acme/app", defaultBranch: branch, origin: "named", profile: null },
  ],
  existingMemories: [],
  priorMessages: priors,
  newMessages: fresh,
});

const trace = (traceId: string, atMs: number, modelInput: MemoryModelInput): ProductionTrace => ({
  traceId,
  atMs,
  sourceKind: "coding_session",
  model: "openai/gpt-5.6-terra",
  promptVersion: "v1",
  costUsd: 0.01,
  inputTokens: 1000,
  outputTokens: 50,
  memoryCount: 0,
  staticPromptChars: 100,
  modelInput,
});

const tailPriors = (fresh: ReadonlyArray<MemoryNewMessageSource>) =>
  Array.map(Array.takeRight(fresh, 6), priorOf);

describe("priorMatchesNew", () => {
  it("matches a clipped prior against the full new message it was cut from", () => {
    const next = message("s1", "agent", "x".repeat(900));

    expect(priorMatchesNew(priorOf(next, 0), next)).toBe(true);
  });

  it("strips the evidence label production adds to new tool messages", () => {
    const raw = "exit 0 after running the test suite";
    const next = message("s1", "tool", `${EVIDENCE_LABEL}\n${raw}`);
    const prior = { ...priorOf(next, 0), text: raw };

    expect(priorMatchesNew(prior, next)).toBe(true);
  });

  it("matches the head of evidence that production truncated in the middle", () => {
    const raw = `${"a".repeat(380)}${"b".repeat(5000)}`;
    const next = message(
      "s1",
      "tool",
      `${EVIDENCE_LABEL}\n${raw.slice(0, 348)}\n[truncated]\n${raw.slice(-2000)}`,
    );
    const prior = { ...priorOf(next, 0), text: `${raw.slice(0, 400)} [truncated]` };

    expect(priorMatchesNew(prior, next)).toBe(true);
  });

  it("refuses a short prior that is only a prefix of a longer unclipped message", () => {
    const prior = priorOf(message("s1", "person", "ok"), 0);

    expect(priorMatchesNew(prior, message("s1", "person", "okay, ship it"))).toBe(false);
  });

  it("refuses a different role even when the text agrees", () => {
    const prior = priorOf(message("s1", "person", "same words"), 0);

    expect(priorMatchesNew(prior, message("s1", "agent", "same words"))).toBe(false);
  });
});

describe("tailMatches", () => {
  it("counts the compared tail when every pair agrees", () => {
    const fresh = [message("s1", "person", "one"), message("s2", "agent", "two")];

    expect(tailMatches(tailPriors(fresh), fresh)).toStrictEqual(Option.some(2));
  });

  it("fails when any compared pair disagrees", () => {
    const one = message("s1", "person", "one");
    const fresh = [one, message("s2", "agent", "two")];
    const priors = [priorOf(one, 0), priorOf(message("s9", "agent", "other"), 1)];

    expect(tailMatches(priors, fresh)).toStrictEqual(Option.none());
  });
});

describe("chainProductionTraces", () => {
  it("chains two interleaved sessions in one bucket by their prior tails", () => {
    const firstA = [message("s1", "person", "start session a")];
    const firstB = [message("s1", "person", "start session b")];
    const secondA = [message("s1", "agent", "a continues")];
    const secondB = [message("s1", "agent", "b continues")];
    const { chains, ambiguousJoins } = chainProductionTraces([
      trace("a1", 0, input([], firstA)),
      trace("b1", MINUTE, input([], firstB)),
      trace("b2", 2 * MINUTE, input(tailPriors(firstB), secondB)),
      trace("a2", 3 * MINUTE, input(tailPriors(firstA), secondA)),
    ]);

    expect(
      Array.map(chains, ({ entries }) => Array.map(entries, ({ trace: t }) => t.traceId)),
    ).toStrictEqual([
      ["a1", "a2"],
      ["b1", "b2"],
    ]);
    expect(Array.map(chains, ({ start }) => start)).toStrictEqual([
      "session_start",
      "session_start",
    ]);
    expect(ambiguousJoins).toStrictEqual([]);
  });

  it("starts an orphan chain when the predecessor is outside the sample", () => {
    const { chains } = chainProductionTraces([
      trace(
        "late",
        0,
        input(tailPriors([message("s1", "person", "earlier")]), [message("s1", "agent", "now")]),
      ),
    ]);

    expect(Array.map(chains, ({ start }) => start)).toStrictEqual(["orphan"]);
  });

  it("never joins sessions on different branches", () => {
    const first = [message("s1", "person", "shared opening")];
    const { chains } = chainProductionTraces([
      trace("main", 0, input([], first, "main")),
      trace("other", MINUTE, input(tailPriors(first), [message("s1", "agent", "next")], "feature")),
    ]);

    expect(chains).toHaveLength(2);
  });

  it("records an ambiguous join when two open tails match the same priors", () => {
    const shared = [message("s1", "person", "same tail")];
    const { chains, ambiguousJoins } = chainProductionTraces([
      trace("x", 0, input([], shared)),
      trace("y", MINUTE, input([], shared)),
      trace("z", 2 * MINUTE, input(tailPriors(shared), [message("s1", "agent", "next")])),
    ]);

    expect(ambiguousJoins).toStrictEqual([{ traceId: "z", candidates: 2 }]);
    expect(Array.map(chains, ({ entries }) => entries.length)).toStrictEqual([1, 2]);
  });

  it("rates a longer overlap exact and a single-message overlap weak", () => {
    const opening = [message("s1", "person", "one"), message("s2", "agent", "two")];
    const middle = [message("s1", "person", "three")];
    const { chains } = chainProductionTraces([
      trace("t1", 0, input([], opening)),
      trace("t2", MINUTE, input(tailPriors(opening), middle)),
      trace(
        "t3",
        2 * MINUTE,
        input(tailPriors([...opening, ...middle]), [message("s1", "agent", "four")]),
      ),
    ]);

    expect(Array.map(chains[0]?.entries ?? [], ({ link }) => link)).toStrictEqual([
      null,
      "exact",
      "weak",
    ]);
  });
});

describe("dropProductionReextractions", () => {
  it("drops an identical window extracted twice seconds apart and keeps the later one", () => {
    const fresh = [message("s1", "person", "same window")];
    const { kept, dropped } = dropProductionReextractions([
      trace("first", 0, input([], fresh)),
      trace("second", 2000, input([], fresh)),
    ]);

    expect(dropped).toStrictEqual(["first"]);
    expect(Array.map(kept, ({ traceId }) => traceId)).toStrictEqual(["second"]);
  });

  it("drops an attempt whose messages are a prefix of a later retry from the same start", () => {
    const { dropped } = dropProductionReextractions([
      trace("attempt", 0, input([], [message("s1", "person", "a")])),
      trace(
        "retry",
        MINUTE,
        input([], [message("s1", "person", "a"), message("s2", "agent", "b")]),
      ),
    ]);

    expect(dropped).toStrictEqual(["attempt"]);
  });

  it("keeps two sessions that start fresh with different messages", () => {
    const { dropped } = dropProductionReextractions([
      trace("one", 0, input([], [message("s1", "person", "a")])),
      trace("two", MINUTE, input([], [message("s1", "person", "b")])),
    ]);

    expect(dropped).toStrictEqual([]);
  });
});
