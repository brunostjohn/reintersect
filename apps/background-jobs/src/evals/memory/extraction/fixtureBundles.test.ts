import type { MemoryEntityType } from "@reintersect/agent-memory";
import { FileSystem } from "@effect/platform";
import { BunContext } from "@effect/platform-bun";
import { describe, expect, it } from "@effect/vitest";
import { MAX_MEMORIES_PER_RUN, MAX_MEMORIES_PER_SCOPE_PER_RUN } from "@reintersect/agent-memory";
import { Array, Effect } from "effect";
import {
  memoryEvalCorpusHash,
  readMemoryEvalFixtureDirectory,
  readMemoryEvalFixtures,
} from "#evals/memory/extraction/fixtureBundles";
import { deterministicMemoryEvalId } from "#evals/memory/extraction/identifierMapping";

const CORPUS = `${import.meta.dirname}/../fixtures/extraction`;

const CUID2_SHAPE = /^[a-z][a-z0-9]{23}$/;

interface GoldEntityInput {
  readonly name: string;
  readonly type: MemoryEntityType;
}

const goldMemory = ({ entities = [] }: { readonly entities?: ReadonlyArray<GoldEntityInput> }) => ({
  id: "broken-gold",
  text: "The Platform circle keeps its incident review doc in a pinned conversation.",
  kind: "knowledge",
  salience: "useful",
  scope: { kind: "circle", circleHandle: "c1" },
  entities,
  supersedes: null,
  required: true,
});

interface BrokenBundleOptions {
  readonly expectation?: Record<string, unknown>;
  readonly gold?: Record<string, unknown>;
  readonly issue: string;
}

const brokenBundleRejection = ({ expectation = {}, gold = {}, issue }: BrokenBundleOptions) =>
  Effect.gen(function* () {
    const fileSystem = yield* FileSystem.FileSystem;

    const root = yield* fileSystem.makeTempDirectoryScoped();
    const directory = `${root}/01-broken`;
    const source = yield* fileSystem.readFileString(`${CORPUS}/09-nothing-to-extract/source.json`);
    const authored = yield* fileSystem.readFileString(
      `${CORPUS}/09-nothing-to-extract/expectation.json`,
    );

    yield* fileSystem.makeDirectory(directory);
    yield* fileSystem.writeFileString(`${directory}/source.json`, source);
    yield* fileSystem.writeFileString(
      `${directory}/expectation.json`,
      JSON.stringify({ ...(JSON.parse(authored) as Record<string, unknown>), ...expectation }),
    );
    yield* fileSystem.writeFileString(
      `${directory}/gold.json`,
      JSON.stringify({ memories: [], relations: [], ...gold }),
    );

    const outcome = yield* Effect.either(readMemoryEvalFixtures(root));

    expect(outcome._tag).toBe("Left");
    expect(String(outcome._tag === "Left" ? outcome.left : "")).toContain(issue);
  }).pipe(Effect.provide(BunContext.layer));

describe("memory eval fixture bundles", () => {
  it.effect("reads the shipped corpus with stable directory names", () =>
    Effect.gen(function* () {
      const fixtures = yield* readMemoryEvalFixtures(CORPUS);

      expect(Array.map(fixtures, (fixture) => fixture.name)).toEqual([
        "01-private-personal-exhaustive",
        "02-shared-work-attribution",
        "03-confidential-guard",
        "04-supersede-role-change",
        "05-forgotten-not-readded",
        "06-echo-and-tool-results",
        "07-execute-brief-is-context",
        "08-relative-dates-across-days",
        "09-nothing-to-extract",
        "10-coding-setup-gotcha",
        "11-coding-flaky-test-and-review-norms",
        "12-circle-judgment-stays-out",
        "13-circle-reason-stays-out",
        "14-circle-instruction-not-knowledge",
        "15-preference-framings",
        "16-coding-session-command-fix",
      ]);
      expect(memoryEvalCorpusHash(fixtures)).toBe(memoryEvalCorpusHash(fixtures));
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("rewrites authored identity slugs to production-shaped ids", () =>
    Effect.gen(function* () {
      const fixture = yield* readMemoryEvalFixtureDirectory(
        `${CORPUS}/01-private-personal-exhaustive`,
      );

      expect(fixture.source.identities.organizationId).toMatch(CUID2_SHAPE);
      expect(fixture.source.identities.organizationId).toBe(
        deterministicMemoryEvalId("01-private-personal-exhaustive", "organization"),
      );
      expect(Array.map(fixture.source.identities.members, (entry) => entry.handle)).toEqual(["m1"]);
      expect(fixture.source.identities.members[0]?.memberId).toMatch(CUID2_SHAPE);
      const conversationIds = Array.flatMap(fixture.source.identities.messageIds, (entry) =>
        entry.kind === "agentConversation" ? [entry.conversationId] : [],
      );

      expect(conversationIds.length).toBe(5);
      expect(Array.every(conversationIds, (id) => CUID2_SHAPE.test(id))).toBe(true);
      expect(Array.map(fixture.source.people, (person) => person.handle)).toEqual(["m1"]);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.effect("maps a coding command message to its own provenance identity", () =>
    Effect.gen(function* () {
      const fixture = yield* readMemoryEvalFixtureDirectory(`${CORPUS}/10-coding-setup-gotcha`);
      const commandIds = Array.flatMap(fixture.source.identities.messageIds, (entry) =>
        entry.kind === "codingCommand" ? [entry.codingCommandId] : [],
      );

      expect(commandIds.length).toBe(3);
      expect(Array.every(commandIds, (id) => CUID2_SHAPE.test(id))).toBe(true);
    }).pipe(Effect.provide(BunContext.layer)),
  );

  it.scoped("rejects a bundle whose expectation names a message that does not exist", () =>
    brokenBundleRejection({
      expectation: { forbiddenScopePromotions: ["s99"] },
      issue: "forbiddenScopePromotions names an unknown message",
    }),
  );

  it.scoped("rejects a gold entity the source never names", () =>
    brokenBundleRejection({
      gold: { memories: [goldMemory({ entities: [{ name: "Datadog", type: "product" }] })] },
      issue: "a gold entity names something the source never says",
    }),
  );

  it.scoped("rejects a gold relation that reaches outside the gold entities", () =>
    brokenBundleRejection({
      gold: {
        memories: [goldMemory({ entities: [{ name: "Platform", type: "organisation" }] })],
        relations: [
          {
            id: "rel-broken",
            subject: "Platform",
            relation: "uses",
            aliases: [],
            object: "Datadog",
            required: true,
          },
        ],
      },
      issue: "a gold relation names something that is not a gold entity",
    }),
  );

  it.scoped("rejects a band that asks for more memories than a run may record", () =>
    brokenBundleRejection({
      expectation: { maxMemories: MAX_MEMORIES_PER_RUN + 1 },
      issue: `maxMemories is above the ${MAX_MEMORIES_PER_RUN} a run may record`,
    }),
  );

  it.scoped("rejects a band that asks for more memories than the gold scopes may record", () =>
    brokenBundleRejection({
      expectation: { maxMemories: MAX_MEMORIES_PER_SCOPE_PER_RUN + 1 },
      gold: { memories: [goldMemory({})] },
      issue: `maxMemories is above the ${MAX_MEMORIES_PER_SCOPE_PER_RUN} that 1 gold scopes may record`,
    }),
  );
});
