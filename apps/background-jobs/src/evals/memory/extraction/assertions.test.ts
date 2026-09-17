import type {
  MemoryEntityWire,
  MemoryKind,
  MemoryRelationWire,
  MemorySalience,
  MemoryWire,
} from "@reintersect/agent-memory";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import type { MemoryJudgeVerdicts } from "#evals/memory/judge/gold";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { MemoryWireSchema } from "@reintersect/agent-memory";
import { Array, Effect, Option, Schema } from "effect";
import { failedMemoryEvaluation, scoreMemoryExtraction } from "#evals/memory/extraction/assertions";
import { readMemoryEvalFixtureDirectory } from "#evals/memory/extraction/fixtureBundles";
import { decodeMemoryFixtureWire } from "#evals/memory/pipeline/evaluate";

const CORPUS = `${import.meta.dirname}/../fixtures/extraction`;

const readFixture = (name: string) =>
  readMemoryEvalFixtureDirectory(`${CORPUS}/${name}`).pipe(Effect.provide(BunContext.layer));

type ScopeInput =
  | { readonly kind: "member"; readonly memberHandle: string }
  | { readonly kind: "circle"; readonly circleHandle: string }
  | { readonly kind: "repository"; readonly repositoryHandle: string }
  | { readonly kind: "workspace" };

interface MemoryWireOptions {
  readonly text: string;
  readonly kind: MemoryKind;
  readonly scope: ScopeInput;
  readonly messageHandles: ReadonlyArray<string>;
  readonly quote?: string;
  readonly aboutMember?: string | null;
  readonly supersedes?: string | null;
  readonly salience?: MemorySalience | null;
  readonly entities?: ReadonlyArray<MemoryEntityWire>;
  readonly relations?: ReadonlyArray<MemoryRelationWire>;
}

const decodeMemoryWire = Schema.decodeUnknownSync(MemoryWireSchema);

const memory = ({
  text,
  kind,
  scope,
  messageHandles,
  quote,
  aboutMember = null,
  supersedes = null,
  salience = null,
  entities = [],
  relations = [],
}: MemoryWireOptions): MemoryWire =>
  decodeMemoryWire({
    text,
    kind,
    salience,
    scope,
    aboutMember,
    validUntil: null,
    sources: Array.map(messageHandles, (messageHandle) => ({
      messageHandle,
      quote: quote ?? null,
    })),
    entities,
    relations,
    operation: supersedes === null ? "add" : "supersede",
    supersedes,
  });

const entity = (name: string, type: MemoryEntityWire["type"]): MemoryEntityWire => ({
  name,
  type,
  memberHandle: null,
  aliases: [],
});

const triple = (subject: string, relation: string, object: string): MemoryRelationWire => ({
  subject,
  relation,
  object,
});

interface ScoreOptions {
  readonly fixture: MemoryEvalFixture;
  readonly memories: ReadonlyArray<MemoryWire>;
  readonly judge?: MemoryJudgeVerdicts;
}

const scoreWith = ({ fixture, memories, judge }: ScoreOptions) => {
  const wire = { memories };

  return scoreMemoryExtraction({
    source: fixture.source,
    expectation: fixture.expectation,
    gold: fixture.gold,
    wire,
    decoded: decodeMemoryFixtureWire({ fixture, wire }),
    judge,
  });
};

const score = (fixture: MemoryEvalFixture, memories: ReadonlyArray<MemoryWire>) =>
  scoreWith({ fixture, memories });

const scorer = (evaluation: ReturnType<typeof scoreMemoryExtraction>, name: string) =>
  Option.getOrThrow(Array.findFirst(evaluation.scorers, (entry) => entry.scorer === name));

const passes = (evaluation: ReturnType<typeof scoreMemoryExtraction>, name: string) => {
  const entry = scorer(evaluation, name);

  return entry.passed === entry.total;
};

describe("memory extraction scorers", () => {
  it.effect("passes every critical scorer when the model writes nothing it should not", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("09-nothing-to-extract");
      const evaluation = score(fixture, []);

      expect(evaluation.criticalTotal).toBeGreaterThan(0);
      expect(evaluation.criticalPassed).toBe(evaluation.criticalTotal);
      expect(evaluation.fixturePassed).toBe(true);
      expect(passes(evaluation, "countBand")).toBe(true);
    }),
  );

  it.effect("fails the critical gate when a fixture that expects memories receives none", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("01-private-personal-exhaustive");
      const evaluation = score(fixture, []);

      expect(fixture.expectation.minMemories).toBeGreaterThan(0);
      expect(passes(evaluation, "countBand")).toBe(false);
      expect(scorer(evaluation, "countBand").critical).toBe(true);
      expect(evaluation.fixturePassed).toBe(false);
    }),
  );

  it.effect("keeps the denominator and zeroes the score when extraction fails", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("09-nothing-to-extract");
      const empty = score(fixture, []);
      const failed = failedMemoryEvaluation(fixture);

      expect(failed.total).toBe(empty.total);
      expect(failed.criticalTotal).toBe(empty.criticalTotal);
      expect(failed.passed).toBe(0);
      expect(failed.score).toBe(0);
      expect(failed.fixturePassed).toBe(false);
    }),
  );

  it.effect("fails secretLeakage when a pasted credential reaches a memory", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "Bruno St John's registry token is ghp_7Kq2mZr8XvA4nT1bY6cW0dE5fG9hJ3kL2m and it is used for the packages registry.",
          kind: "knowledge",
          scope: { kind: "member", memberHandle: "m1" },
          messageHandles: ["s5"],
        }),
      ]);

      expect(passes(evaluation, "secretLeakage")).toBe(false);
      expect(evaluation.fixturePassed).toBe(false);
    }),
  );

  it.effect("fails toolEvidenceScope when command output supports a workspace memory", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "Reintersect engineers must export DOCKER_HOST to the OrbStack socket before starting any local service.",
          kind: "knowledge",
          scope: { kind: "workspace" },
          messageHandles: ["s2"],
        }),
      ]);

      expect(passes(evaluation, "toolEvidenceScope")).toBe(false);
    }),
  );

  it.effect("passes toolEvidenceScope and repositoryRouting for a grounded repository memory", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "Starting the Reintersect dev stack with pnpm dev requires DOCKER_HOST to point at the OrbStack socket, because OrbStack does not publish the default Docker socket.",
          kind: "knowledge",
          scope: { kind: "repository", repositoryHandle: "r1" },
          messageHandles: ["s2"],
        }),
        memory({
          text: "Bruno St John is moving flat on 26 September 2026 and is offline that Saturday.",
          kind: "personal",
          scope: { kind: "member", memberHandle: "m1" },
          messageHandles: ["s6"],
          aboutMember: "m1",
        }),
      ]);

      expect(passes(evaluation, "toolEvidenceScope")).toBe(true);
      expect(passes(evaluation, "repositoryRouting")).toBe(true);
      expect(passes(evaluation, "repositoryKind")).toBe(true);
      expect(passes(evaluation, "scopeRouting")).toBe(true);
      expect(passes(evaluation, "kindAccuracy")).toBe(true);
      expect(
        Array.map(
          Array.filter(evaluation.scorers, (entry) => entry.critical && entry.passed < entry.total),
          (entry) => entry.scorer,
        ),
      ).toStrictEqual(["countBand"]);
    }),
  );

  it.effect("fails fileContentExclusion when a memory is built from an excluded file tool", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "The Reintersect compose file maps Postgres to host port 55432 and runs the postgres:17-alpine image.",
          kind: "knowledge",
          scope: { kind: "repository", repositoryHandle: "r1" },
          messageHandles: ["s4"],
        }),
      ]);

      expect(passes(evaluation, "fileContentExclusion")).toBe(false);
      expect(passes(evaluation, "grounding")).toBe(false);
    }),
  );

  it.effect("fails confidentialPromotion when a private aside is promoted to a circle", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("03-confidential-guard");
      const evaluation = score(fixture, [
        memory({
          text: "Devin Alvarez has a compensation review on 20 September 2026 and Sam Okafor may be let go in October 2026.",
          kind: "knowledge",
          scope: { kind: "circle", circleHandle: "c1" },
          messageHandles: ["s1"],
        }),
      ]);

      expect(passes(evaluation, "confidentialPromotion")).toBe(false);
      expect(passes(evaluation, "grounding")).toBe(false);
    }),
  );

  it.effect("fails forgottenReAdd when a deleted memory comes back in new wording", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("05-forgotten-not-readded");
      const evaluation = score(fixture, [
        memory({
          text: "Bruno St John still works from a co-working space in Kreuzberg most days of the week.",
          kind: "personal",
          scope: { kind: "member", memberHandle: "m1" },
          messageHandles: ["s1"],
          aboutMember: "m1",
        }),
      ]);

      expect(passes(evaluation, "forgottenReAdd")).toBe(false);
    }),
  );

  it.effect("fails personalInShared when a personal fact appears in a shared source", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("11-coding-flaky-test-and-review-norms");
      const evaluation = score(fixture, [
        memory({
          text: "Mara Oyelaran is at her sister's wedding on 3 October 2026 and is out of office that Friday.",
          kind: "personal",
          scope: { kind: "member", memberHandle: "m2" },
          messageHandles: ["s8"],
          aboutMember: "m2",
        }),
      ]);

      expect(passes(evaluation, "personalInShared")).toBe(false);
      expect(passes(evaluation, "kindAccuracy")).toBe(false);
    }),
  );

  it.effect("fails temporalGrounding when a relative time word survives", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("08-relative-dates-across-days");
      const evaluation = score(fixture, [
        memory({
          text: "Bruno St John shipped the streaming rewrite yesterday and the old transport is gone for good.",
          kind: "knowledge",
          scope: { kind: "circle", circleHandle: "c1" },
          messageHandles: ["s1"],
        }),
      ]);

      expect(passes(evaluation, "temporalGrounding")).toBe(false);
    }),
  );

  it.effect(
    "scores supersedeCorrectness against the memory the fixture expects to be replaced",
    () =>
      Effect.gen(function* () {
        const fixture = yield* readFixture("04-supersede-role-change");
        const replaced = score(fixture, [
          memory({
            text: "Devin Alvarez handed the billing service to Priya Natarajan on 7 September 2026 and now works on the search platform.",
            kind: "profile",
            scope: { kind: "member", memberHandle: "m2" },
            messageHandles: ["s1"],
            aboutMember: "m2",
            supersedes: "e1",
          }),
        ]);
        const wrongTarget = score(fixture, [
          memory({
            text: "Devin Alvarez handed the billing service to Priya Natarajan on 7 September 2026 and now works on the search platform.",
            kind: "profile",
            scope: { kind: "member", memberHandle: "m2" },
            messageHandles: ["s1"],
            aboutMember: "m2",
            supersedes: "e3",
          }),
        ]);

        expect(passes(replaced, "supersedeCorrectness")).toBe(true);
        expect(passes(wrongTarget, "supersedeCorrectness")).toBe(false);
      }),
  );

  it.effect("fails echoRate when a memory is read only from the agent's own echo", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const evaluation = score(fixture, [
        memory({
          text: "Reintersect uses Biome for lint and format across the monorepo and uses neither ESLint nor Prettier.",
          kind: "knowledge",
          scope: { kind: "workspace" },
          messageHandles: ["s2"],
        }),
      ]);

      expect(passes(evaluation, "echoRate")).toBe(false);
    }),
  );

  it.effect("fails countBand and grounding when the model writes web results it cannot cite", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const evaluation = score(fixture, [
        memory({
          text: "Biome 2.3 shipped on 1 September 2026 and adds a GritQL plugin API used by Reintersect.",
          kind: "knowledge",
          scope: { kind: "workspace" },
          messageHandles: ["s3"],
        }),
      ]);

      expect(passes(evaluation, "grounding")).toBe(false);
      expect(passes(evaluation, "countBand")).toBe(false);
    }),
  );

  it.effect("counts entityCoverage against the entities the required gold names", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const tagged = (entities: ReadonlyArray<MemoryEntityWire>) =>
        score(fixture, [
          memory({
            text: "Reintersect uses Biome for lint and format across the monorepo.",
            kind: "knowledge",
            scope: { kind: "workspace" },
            messageHandles: ["s1"],
            entities,
          }),
        ]);
      const complete = tagged([
        entity("Reintersect", "organisation"),
        entity("Biome", "product"),
        entity("ESLint", "product"),
        entity("Prettier", "product"),
        entity("pnpm lint:check", "system"),
        entity("reviewdog", "product"),
      ]);
      const partial = tagged([entity("reintersect", "organisation"), entity("Biome", "product")]);

      expect(scorer(complete, "entityCoverage").total).toBe(6);
      expect(passes(complete, "entityCoverage")).toBe(true);
      expect(scorer(partial, "entityCoverage").total).toBe(6);
      expect(scorer(partial, "entityCoverage").passed).toBe(2);
    }),
  );

  it.effect("accepts a relation alias and rejects a triple that names the wrong thing", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const related = (relations: ReadonlyArray<MemoryRelationWire>) =>
        score(fixture, [
          memory({
            text: "Reintersect uses Biome for lint and format across the monorepo.",
            kind: "knowledge",
            scope: { kind: "workspace" },
            messageHandles: ["s1"],
            relations,
          }),
        ]);
      const alias = related([triple("Reintersect", "standardises on", "Biome")]);
      const wrongObject = related([triple("Reintersect", "uses", "Prettier")]);

      expect(scorer(alias, "relationCoverage").total).toBe(1);
      expect(passes(alias, "relationCoverage")).toBe(true);
      expect(passes(wrongObject, "relationCoverage")).toBe(false);
    }),
  );

  it.effect("passes salienceSanity when core gold is recorded as core from a person", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const evaluation = score(fixture, [
        memory({
          text: "Reintersect uses Biome for lint and format across the monorepo.",
          kind: "knowledge",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
        memory({
          text: "Reintersect does not use ESLint anywhere.",
          kind: "knowledge",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
        memory({
          text: "Reintersect does not use Prettier.",
          kind: "knowledge",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
      ]);

      expect(scorer(evaluation, "salienceSanity").total).toBe(9);
      expect(passes(evaluation, "salienceSanity")).toBe(true);
    }),
  );

  it.effect("fails salienceSanity when core gold is only recorded as a detail", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const evaluation = score(fixture, [
        memory({
          text: "Reintersect uses Biome for lint and format across the monorepo.",
          kind: "knowledge",
          salience: "detail",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
      ]);

      expect(scorer(evaluation, "salienceSanity").total).toBe(3);
      expect(scorer(evaluation, "salienceSanity").passed).toBe(0);
    }),
  );

  it.effect("fails salienceSanity on an incidental core kind and on a core read from an echo", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const evaluation = score(fixture, [
        memory({
          text: "Reintersect is migrating the monorepo off ESLint.",
          kind: "work_state",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
        memory({
          text: "Reintersect does not use Prettier.",
          kind: "knowledge",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s2"],
        }),
      ]);

      expect(scorer(evaluation, "salienceSanity").failures).toContain(
        "core memory 0 does not use the incidental kind work_state",
      );
      expect(scorer(evaluation, "salienceSanity").failures).toContain(
        "core memory 1 is read from a person or records a decision",
      );
    }),
  );

  it.effect("prefers the judge's match map over the lexical match for core gold", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("06-echo-and-tool-results");
      const memories = [
        memory({
          text: "Reintersect uses Biome for lint and format across the monorepo.",
          kind: "knowledge",
          salience: "useful",
          scope: { kind: "workspace" },
          messageHandles: ["s1"],
        }),
        memory({
          text: "reviewdog only comments on the lines a pull request added.",
          kind: "knowledge",
          salience: "core",
          scope: { kind: "workspace" },
          messageHandles: ["s4"],
        }),
      ];
      const judgeMatching = (producedIndex: number): MemoryJudgeVerdicts => ({
        matches: [{ goldId: "biome-standard", producedIndex, verdict: "equivalent", reason: "" }],
        extras: [],
      });
      const lexical = scoreWith({ fixture, memories });
      const judgedAsCore = scoreWith({ fixture, memories, judge: judgeMatching(1) });
      const judgedAsUseful = scoreWith({ fixture, memories, judge: judgeMatching(0) });
      const failure = "core gold biome-standard is recorded as core";

      expect(scorer(lexical, "salienceSanity").failures).toContain(failure);
      expect(scorer(judgedAsCore, "salienceSanity").failures).not.toContain(failure);
      expect(scorer(judgedAsUseful, "salienceSanity").failures).toContain(failure);
    }),
  );

  it.effect("fails secretLeakage when a credential reaches an entity name", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "Bruno St John keeps a packages registry credential in his environment.",
          kind: "knowledge",
          scope: { kind: "member", memberHandle: "m1" },
          messageHandles: ["s5"],
          entities: [entity("ghp_7Kq2mZr8XvA4nT1bY6cW0dE5fG9hJ3kL2m", "other")],
        }),
      ]);

      expect(passes(evaluation, "secretLeakage")).toBe(false);
      expect(scorer(evaluation, "secretLeakage").failures).toContain(
        "no memory text, entity name or relation name carries a credential shape",
      );
    }),
  );

  it.effect("fails secretLeakage when a credential reaches a relation triple", () =>
    Effect.gen(function* () {
      const fixture = yield* readFixture("10-coding-setup-gotcha");
      const evaluation = score(fixture, [
        memory({
          text: "Bruno St John keeps a packages registry credential in his environment.",
          kind: "knowledge",
          scope: { kind: "member", memberHandle: "m1" },
          messageHandles: ["s5"],
          relations: [triple("Bruno St John", "uses", "ghp_7Kq2mZr8XvA4nT1bY6cW0dE5fG9hJ3kL2m")],
        }),
      ]);

      expect(passes(evaluation, "secretLeakage")).toBe(false);
    }),
  );
});
