import type { ReferenceContextOutput } from "#referenceContext/contextualisePrompt";
import type { ReferenceContextGenerationInput } from "#referenceContext/generate";
import type { ReferenceContextDecisionInput } from "#referenceContext/pipeline";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { describe, expect, it } from "@effect/vitest";
import { ExternalReferenceDetails } from "@reintersect/effect/schema";
import { Effect, Layer, Option, Ref, Schema } from "effect";
import {
  ReferenceContextGeneration,
  ReferenceContextGenerationError,
} from "#referenceContext/generate";
import { decideReferenceContext } from "#referenceContext/pipeline";

const FIXTURES = join(
  dirname(createRequire(import.meta.url).resolve("@reintersect/effect/referenceLines")),
  "fixtures",
);

const fixture = (name: string) =>
  Schema.decodeUnknownSync(ExternalReferenceDetails)(
    JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")).details,
  );

const PAGE_TEXT =
  "A job is stalled when its lock expires before the worker finishes it. Long synchronous work that blocks the event loop stops the worker from renewing the lock.";
const QUOTE =
  "Long synchronous work that blocks the event loop stops the worker from renewing the lock.";
const LINE = "Explains Maya's double runs: a busy worker loses its hold on the job.";
const PROSE =
  "The digest queue keeps stalling after deploys, jobs sit in active for minutes and then run twice.";

const WEB_INPUT: ReferenceContextDecisionInput = {
  body: Option.some({ source: "readability", text: PAGE_TEXT }),
  currentRevision: "rev-1",
  dailyCap: 300,
  details: fixture("48-web-page"),
  generatedCount: 0,
  generatedLast24h: 0,
  host: {
    authorMemberId: "member_1",
    authorUserId: "user_1",
    circleName: "Platform",
    commentId: null,
    connected: false,
    hostKey: "post",
    organizationId: "org_1",
    postId: "post_1",
    teamId: "team_1",
  },
  memory: {
    decisions: [],
    memories: [{ id: "memory_1", key: "m1", recordedOn: "2026-09-12", text: "Deploys drain." }],
  },
  nodeTitle: null,
  prior: null,
  prose: PROSE,
  record: {
    provider: "Web",
    externalRef: "web:https://svelte.dev/blog/runes",
    url: "https://svelte.dev/blog/runes",
    title: "Introducing runes",
    description: "Rethinking rethinking reactivity",
    state: null,
    authorLogin: null,
    authorName: null,
    authorAvatarUrl: null,
    externalCreatedAt: null,
    externalUpdatedAt: null,
    details: {},
    syncedAt: new Date("2026-09-25T10:00:00Z"),
    goneAt: null,
  },
  today: "2026-09-25",
  transcript: `Title: Queue stalls\n\nMaya: ${PROSE}`,
};

const PULL_REQUEST_INPUT: ReferenceContextDecisionInput = {
  ...WEB_INPUT,
  body: Option.none(),
  details: fixture("15-pr-merged"),
  record: {
    ...WEB_INPUT.record,
    provider: "Github",
    externalRef: "github:pr:reintersect/reintersect#1712",
    url: "https://github.com/reintersect/reintersect/pull/1712",
    title: "Cap the memory window",
  },
};

const written = (overrides: Partial<ReferenceContextOutput>): ReferenceContextOutput => ({
  decision: "write",
  reason: null,
  line: LINE,
  quote: null,
  memoryKey: null,
  ...overrides,
});

type Answer = Effect.Effect<ReferenceContextOutput, ReferenceContextGenerationError>;

const stubGeneration = (answer: Answer) =>
  Layer.succeed(
    ReferenceContextGeneration,
    ReferenceContextGeneration.make({
      generate: () =>
        Effect.map(answer, (output) => ({ costUsd: 0.0004, model: "openai/gpt-5.6-luna", output })),
    }),
  );

const failingGeneration = Layer.succeed(
  ReferenceContextGeneration,
  ReferenceContextGeneration.make({
    generate: () => Effect.die("A gate stop never asks the model"),
  }),
);

describe("decideReferenceContext", () => {
  it.effect("stops at a gate without asking the model", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext({
        ...WEB_INPUT,
        record: { ...WEB_INPUT.record, syncedAt: null },
      });

      expect(outcome).toMatchObject({
        status: "pending",
        reason: null,
        decidedBy: "gate",
        line: null,
        prompt: null,
        wire: null,
      });
    }).pipe(Effect.provide(failingGeneration)),
  );

  it.effect("skips a thin thread at the gate", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext({ ...WEB_INPUT, prose: "Sharing this." });

      expect(outcome).toMatchObject({
        status: "skipped",
        reason: "thread_too_thin",
        decidedBy: "gate",
      });
    }).pipe(Effect.provide(failingGeneration)),
  );

  it.effect("keeps a prior decision at the same revision", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext({
        ...WEB_INPUT,
        prior: {
          attempts: 1,
          reason: "nothing_to_add",
          recordRevision: "rev-1",
          status: "skipped",
        },
      });

      expect(outcome).toMatchObject({
        status: "skipped",
        reason: "nothing_to_add",
        decidedBy: "gate",
      });
    }).pipe(Effect.provide(failingGeneration)),
  );

  it.effect("writes a ready line with the quote the model copied from the page", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(WEB_INPUT);

      expect(outcome).toMatchObject({
        status: "ready",
        reason: null,
        line: LINE,
        quote: QUOTE,
        quoteSource: "model",
        memoryKey: "m1",
        decidedBy: "model",
        kind: "web_page",
        model: "openai/gpt-5.6-luna",
        costUsd: 0.0004,
      });
      expect(outcome.wire).toStrictEqual(written({ quote: QUOTE, memoryKey: "m1" }));
      expect(outcome.prompt).toMatchObject({
        circleName: WEB_INPUT.host.circleName,
        today: WEB_INPUT.today,
        transcript: WEB_INPUT.transcript,
      });
    }).pipe(
      Effect.provide(stubGeneration(Effect.succeed(written({ quote: QUOTE, memoryKey: "m1" })))),
    ),
  );

  it.effect("records the skip the model chose", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(WEB_INPUT);

      expect(outcome).toMatchObject({
        status: "skipped",
        reason: "title_says_it",
        line: null,
        quote: null,
        decidedBy: "model",
      });
    }).pipe(
      Effect.provide(
        stubGeneration(
          Effect.succeed(written({ decision: "skip", reason: "title_says_it", line: null })),
        ),
      ),
    ),
  );

  it.effect("fails a line that breaks an invariant and keeps its reason", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(WEB_INPUT);

      expect(outcome).toMatchObject({
        status: "failed",
        reason: "invariant_banned",
        line: null,
        quote: null,
        decidedBy: "model",
      });
    }).pipe(
      Effect.provide(
        stubGeneration(Effect.succeed(written({ line: "This page explains the PR stall." }))),
      ),
    ),
  );

  it.effect("drops a quote for a kind that has no quotable text", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(PULL_REQUEST_INPUT);

      expect(outcome).toMatchObject({
        status: "ready",
        kind: "pull_request",
        quote: null,
        quoteSource: null,
      });
    }).pipe(Effect.provide(stubGeneration(Effect.succeed(written({ quote: QUOTE }))))),
  );

  it.effect("drops a memory key the prompt never offered", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(WEB_INPUT);

      expect(outcome).toMatchObject({ status: "ready", memoryKey: null });
    }).pipe(Effect.provide(stubGeneration(Effect.succeed(written({ memoryKey: "m9" }))))),
  );

  it.effect("surfaces a model failure as a failed generation", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext(WEB_INPUT);

      expect(outcome).toMatchObject({ status: "failed", reason: "generation" });
    }).pipe(Effect.provide(stubGeneration(Effect.fail(new ReferenceContextGenerationError())))),
  );

  it.effect("asks nothing about a connected circle's pull request with no circle memory", () =>
    Effect.gen(function* () {
      const outcome = yield* decideReferenceContext({
        ...PULL_REQUEST_INPUT,
        host: { ...PULL_REQUEST_INPUT.host, connected: true },
        memory: { decisions: [], memories: [] },
        nodeTitle: "Cap the memory window",
      });

      expect(outcome).toMatchObject({
        status: "skipped",
        reason: "no_content",
        decidedBy: "gate",
      });
    }).pipe(Effect.provide(failingGeneration)),
  );

  it.effect("prompts a connected circle's pull request with its title and circle memory only", () =>
    Effect.gen(function* () {
      const prompts = yield* Ref.make<ReadonlyArray<ReferenceContextGenerationInput>>([]);
      const recording = Layer.succeed(
        ReferenceContextGeneration,
        ReferenceContextGeneration.make({
          generate: (input) =>
            Ref.update(prompts, (seen) => [...seen, input]).pipe(
              Effect.as({ costUsd: 0.0004, model: "openai/gpt-5.6-luna", output: written({}) }),
            ),
        }),
      );

      const outcome = yield* decideReferenceContext({
        ...PULL_REQUEST_INPUT,
        host: { ...PULL_REQUEST_INPUT.host, connected: true },
        nodeTitle: "Cap the memory window",
      }).pipe(Effect.provide(recording));
      const [prompt] = yield* Ref.get(prompts);

      expect(outcome).toMatchObject({ status: "ready", kind: "pull_request" });
      expect(prompt?.prompt).toMatchObject({
        facts: [],
        text: null,
        title: "Cap the memory window",
        memories: PULL_REQUEST_INPUT.memory.memories,
      });
    }),
  );
});
