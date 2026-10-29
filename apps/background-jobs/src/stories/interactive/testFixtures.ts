import type { StoryCollabRecordedRequest, StoryCollabRecordedWrite } from "#stories/collab/types";
import { createId } from "@paralleldrive/cuid2";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { OpenRouterModelsTest } from "@reintersect/effect/ai";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { paragraph, storyDocJson, text } from "@reintersect/story-doc/testing";
import { createTextAnchor } from "@reintersect/tiptap/isomorphic";
import { STORY_NODE, type StoryNodeJson } from "@reintersect/tiptap/isomorphic/story/attrs";
import {
  Array,
  Clock,
  ConfigProvider,
  Duration,
  Effect,
  Layer,
  MutableRef,
  Option,
  Schema,
} from "effect";
import { makeStoryCollabClientMemory } from "#stories/collab/memory";
import { STORY_FRONTIER_MODEL } from "#stories/model/routes";
import { makeStoryTaskLogMemory } from "#stories/task/testFixtures";
import { StoryInteractiveReads } from "./reads.ts";
import { STORY_AGENT_RUN_SELECT } from "./types.ts";

export const INTERACTIVE_TEST_TIMEOUT = { timeout: 60_000 };

export const INTERACTIVE_NOW = Date.parse("2026-10-24T12:00:00.000Z");

export const PROMPT_BLOCK_ID = "prompt1";

export const LAUNCH_SOURCE = {
  kind: "post",
  ref: "post_launch",
  quote: "The launch moved to Friday.",
} as const;

export const instantSleepClock = (start: number) => {
  const now = MutableRef.make(start);
  const nanos = () => BigInt(Math.floor(MutableRef.get(now) * 1_000_000));

  return {
    [Clock.ClockTypeId]: Clock.ClockTypeId,
    unsafeCurrentTimeMillis: () => MutableRef.get(now),
    currentTimeMillis: Effect.sync(() => MutableRef.get(now)),
    unsafeCurrentTimeNanos: nanos,
    currentTimeNanos: Effect.sync(nanos),
    sleep: (duration: Duration.Duration) =>
      Effect.sync(() => {
        MutableRef.update(now, (millis) => millis + Duration.toMillis(duration));
      }),
  } satisfies Clock.Clock;
};

export const cited = (value: string): StoryNodeJson =>
  text(value, { type: "provenance", attrs: { sources: [LAUNCH_SOURCE] } });

export const regionMarker = (blockId: string, kind: "now" | "history"): StoryNodeJson => ({
  type: STORY_NODE.region,
  attrs: { blockId, kind },
});

export const promptNode = (blockId: string, prompt: string): StoryNodeJson => ({
  type: STORY_NODE.agentPrompt,
  attrs: { blockId, runId: null, askedByMemberId: null, state: "draft" },
  content: [text(prompt)],
});

export const LAUNCH_TEXT = "The launch moved to Friday.";

export const STEER_TEXT = "First sentence here. The team will review the plan soon. Last one.";

export const segmentDoc = (prompt = "Write about the launch") =>
  storyDocJson(
    "Launch",
    regionMarker("rn", "now"),
    paragraph("n1", cited(LAUNCH_TEXT)),
    promptNode(PROMPT_BLOCK_ID, prompt),
    regionMarker("rh", "history"),
  );

export const steerDoc = (body = STEER_TEXT) =>
  storyDocJson(
    "Launch",
    regionMarker("rn", "now"),
    paragraph("n1", cited(LAUNCH_TEXT)),
    paragraph("p1", text(body)),
    regionMarker("rh", "history"),
  );

export interface PassageAnchorOptions {
  readonly blockId: string;
  readonly blockText: string;
  readonly exact: string;
}

export const passageAnchor = ({ blockId, blockText, exact }: PassageAnchorOptions) => {
  const start = blockText.indexOf(exact);

  return {
    blockId,
    ...createTextAnchor({ text: `${blockText}\n`, start, end: start + exact.length }),
  };
};

const sse = (chunk: unknown) => `data: ${JSON.stringify(chunk)}\n\n`;

export const openRouterTextStream = (deltas: ReadonlyArray<string>, costUsd = 0.01) =>
  new Response(
    Array.join(
      [
        ...Array.map(deltas, (content, index) =>
          sse({
            id: "gen-segment",
            model: STORY_FRONTIER_MODEL,
            provider: "OpenAI",
            choices: [
              { index: 0, delta: index === 0 ? { role: "assistant", content } : { content } },
            ],
          }),
        ),
        sse({
          id: "gen-segment",
          choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
          usage: { prompt_tokens: 30, completion_tokens: 12, total_tokens: 42, cost: costUsd },
        }),
        "data: [DONE]\n\n",
      ],
      "",
    ),
    { headers: { "Content-Type": "text/event-stream" } },
  );

const InteractiveRequestSchema = Schema.Struct({
  model: Schema.String,
  stream: Schema.optional(Schema.Boolean),
  temperature: Schema.optional(Schema.Number),
  messages: Schema.Array(
    Schema.Struct({ role: Schema.String, content: Schema.optional(Schema.Unknown) }),
  ),
});

export type InteractiveRequest = typeof InteractiveRequestSchema.Type;

export const scriptedInteractiveModel = (
  reply: (request: InteractiveRequest, index: number) => Response | Promise<Response>,
) => {
  const requests: Array<InteractiveRequest> = [];

  const fetch = Object.assign(
    async (input: string | URL | Request, init?: RequestInit) => {
      const request = Schema.decodeUnknownSync(InteractiveRequestSchema)(
        await new Request(input, init).json(),
      );

      requests.push(request);

      return reply(request, requests.length - 1);
    },
    { preconnect: () => undefined },
  );

  return { requests, layer: OpenRouterModelsTest(fetch) };
};

export const StoryInteractiveReadsTest = Layer.succeed(StoryInteractiveReads, {
  prepare: () => Effect.succeed({ readTools: {}, privacy: false }),
});

export type InteractiveCollab = Effect.Effect.Success<typeof makeStoryCollabClientMemory>;

export interface InteractiveWorld {
  readonly collab: InteractiveCollab;
  readonly model: ReturnType<typeof scriptedInteractiveModel>;
}

export const withInteractiveWorld = <A, E, R>(
  script: (
    collab: InteractiveCollab,
  ) => (request: InteractiveRequest, index: number) => Response | Promise<Response>,
  body: (world: InteractiveWorld) => Effect.Effect<A, E, R>,
) =>
  Effect.gen(function* () {
    const collab = yield* makeStoryCollabClientMemory;
    const log = yield* makeStoryTaskLogMemory;

    const model = scriptedInteractiveModel(script(collab));

    return yield* body({ collab, model }).pipe(
      Effect.provide(
        Layer.mergeAll(
          collab.layer,
          log.layer,
          model.layer,
          StoryInteractiveReadsTest,
          AnalyticsTestLayer,
          AiObservabilityDisabled,
        ),
      ),
      Effect.withClock(instantSleepClock(INTERACTIVE_NOW)),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
    );
  });

export const seedPairStory = Effect.flatMap(PrismaService, (db) =>
  db.story.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      audienceKind: "pair",
      audiencePairAId: BRUNO_MEMBER_ID,
      audiencePairBId: FABIA_MEMBER_ID,
      title: "Launch",
      createdByKind: "agent",
    },
    select: { id: true },
  }),
);

export interface SeedRunOptions {
  readonly storyId: string;
  readonly kind: "prompt" | "steer";
  readonly instruction: string;
  readonly promptBlockId?: string;
  readonly anchor?: {
    readonly blockId: string;
    readonly exact: string;
    readonly prefix: string;
    readonly suffix: string;
    readonly start: number;
  };
  readonly retryOfRunId?: string;
  readonly attempt?: number;
}

export const seedRun = Effect.fn("stories.interactive.test.seedRun")(function* ({
  storyId,
  kind,
  instruction,
  promptBlockId,
  anchor,
  retryOfRunId,
  attempt,
}: SeedRunOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.storyAgentRun.create({
    data: {
      id,
      storyId,
      memberId: BRUNO_MEMBER_ID,
      kind,
      state: "queued",
      promptBlockId: promptBlockId ?? null,
      anchor,
      instruction,
      retryOfRunId: retryOfRunId ?? null,
      attempt: attempt ?? 1,
    },
  });
  yield* db.storySteer.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      storyId,
      kind: kind === "prompt" ? "prompt" : "highlight",
      memberId: BRUNO_MEMBER_ID,
      runId: id,
      instruction,
    },
  });

  return id;
});

export const runRecord = Effect.fn("stories.interactive.test.runRecord")(function* (runId: string) {
  const db = yield* PrismaService;

  return yield* db.storyAgentRun.findUniqueOrThrow({
    where: { id: runId },
    select: { ...STORY_AGENT_RUN_SELECT, error: true },
  });
});

const isWrite = (request: StoryCollabRecordedRequest): request is StoryCollabRecordedWrite =>
  request._tag === "write";

export const collabWrites = (collab: InteractiveCollab) =>
  Effect.map(collab.requests, Array.filter(isWrite));

export const coreTexts = (collab: InteractiveCollab, storyId: string) =>
  Effect.map(collab.core(storyId), (core) =>
    Option.match(core, {
      onNone: () => [],
      onSome: (doc) => Array.map(doc.children, (child) => child.textContent),
    }),
  );

export const coreNode = (collab: InteractiveCollab, storyId: string, blockId: string) =>
  Effect.map(collab.core(storyId), (core) =>
    Option.flatMap(core, (doc) =>
      Array.findFirst(doc.children, (child) => child.attrs.blockId === blockId),
    ),
  );
