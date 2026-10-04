import type {
  CircleNamingOutput,
  CircleReviewOutput,
  GroupingChannel,
  NamedCircle,
} from "@reintersect/chat-import/grouping";
import { OpenRouterClient } from "@effect/ai-openrouter";
import { describe, expect, it } from "@effect/vitest";
import { buildFeatures, GROUPING_PROMPT_VERSION } from "@reintersect/chat-import/grouping";
import { AiObservabilityDisabled } from "@reintersect/effect/services";
import { Array, Effect, Fiber, Layer, Order, TestClock } from "effect";
import { vi } from "vitest";
import { StreamObjectError } from "#ai/streamObject";
import { CHAT_IMPORT_GROUPING_NAMING_CONCURRENCY } from "#chatImport/grouping/config";
import { runNamingStage } from "#chatImport/grouping/naming";

const IMPORT_ID = "chat-import-grouping-naming";

const MODEL = "google/gemini-3.5-flash";

const FALLBACK_EMOJI = "💬";

interface FakeCall {
  readonly prompt: string;
  readonly schemaName: string;
  readonly sessionId?: string;
  readonly observability: {
    readonly spanName: string;
    readonly prompt?: { readonly name: string; readonly version: string };
  };
}

const fake = vi.hoisted(() => ({
  calls: [] as Array<FakeCall>,
  inFlight: 0,
  maxInFlight: 0,
  respond: (_call: FakeCall): Effect.Effect<unknown, StreamObjectError> => {
    throw new Error("Install a responder with respondWith before naming");
  },
}));

vi.mock("#ai/streamObject", async (importOriginal) => {
  const actual = await importOriginal<typeof import("#ai/streamObject")>();
  const { Effect: EffectRuntime } = await import("effect");

  return {
    ...actual,
    streamObject: (call: FakeCall) =>
      EffectRuntime.suspend(() => {
        fake.calls.push(call);

        return fake.respond(call);
      }),
  };
});

const testLayer = Layer.mergeAll(
  AiObservabilityDisabled,
  Layer.succeed(OpenRouterClient.OpenRouterClient, {} as never),
);

type Reply<A> = Effect.Effect<
  { readonly value: A; readonly costUsd: number | null },
  StreamObjectError
>;

interface Responder {
  readonly naming: (
    communityIds: ReadonlyArray<number>,
    call: FakeCall,
  ) => Reply<CircleNamingOutput>;
  readonly review?: (call: FakeCall) => Reply<CircleReviewOutput>;
}

const reply = <A>(value: A, costUsd: number | null = 0.01) =>
  Effect.succeed({ value, usage: {}, costUsd, model: MODEL });

const failure = (reason: StreamObjectError["reason"]) =>
  Effect.fail(new StreamObjectError({ reason, message: `Fake ${reason} failure` }));

const promptCommunityIds = (prompt: string) =>
  Array.map(Array.fromIterable(prompt.matchAll(/^#(\d+) \(/gm)), (match) =>
    globalThis.Number(match[1]),
  );

const circle = (communityId: number, fields: Partial<NamedCircle> = {}): NamedCircle => ({
  communityId,
  name: `Circle ${communityId}`,
  emoji: "🙂",
  description: `Work for community ${communityId}`,
  kind: "team",
  coherent: true,
  ...fields,
});

const answerAll = (communityIds: ReadonlyArray<number>) =>
  reply({ circles: Array.map(communityIds, (communityId) => circle(communityId)) });

const emptyReview = () => reply({ merges: [], renames: [] }, 0.02);

const respondWith = ({ naming, review = emptyReview }: Responder) =>
  Effect.sync(() => {
    fake.calls.length = 0;
    fake.inFlight = 0;
    fake.maxInFlight = 0;
    fake.respond = (call) =>
      call.schemaName === "circle_naming"
        ? naming(promptCommunityIds(call.prompt), call)
        : review(call);
  });

const callsNamed = (schemaName: string) =>
  Array.filter(fake.calls, (call) => call.schemaName === schemaName);

interface FixtureOptions {
  readonly communities: number;
  readonly membersPerCommunity?: number;
  readonly channelName?: (community: number, member: number) => string;
}

const roomName = (community: number, member: number) => `team${community}-room${member}`;

const channel = (
  index: number,
  fields: Pick<GroupingChannel, "name"> & Partial<GroupingChannel>,
): GroupingChannel => ({
  sourceChannelId: `C${String(index).padStart(5, "0")}`,
  topic: "",
  purpose: "",
  memberCount: 3,
  activeDaysInWindow: 2,
  recentMessageCount: null,
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botNames: [],
  activityCoveredSinceMs: null,
  membersUnknown: false,
  kind: "text",
  categoryName: null,
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  memberSourceIds: ["U1"],
  sourceCreatedAtMs: null,
  newestMessageAtMs: null,
  ...fields,
});

interface StageFixtureOptions {
  readonly channels: ReadonlyArray<GroupingChannel>;
  readonly people: ReadonlyArray<string>;
  readonly communities: ReadonlyArray<ReadonlyArray<number>>;
}

const stageFixture = ({ channels, people, communities }: StageFixtureOptions) => {
  const featureSet = buildFeatures({
    providerLabel: "Slack",
    channels,
    people: Array.map(people, (sourceUserId) => ({ sourceUserId, isBot: false, isDeleted: false })),
    nowMs: Date.UTC(2026, 9, 1),
    windowDays: 30,
  });

  return {
    importId: IMPORT_ID,
    workspaceName: "Acme",
    model: MODEL,
    featureSet,
    graph: { nodes: Array.map(featureSet.features, (feature) => feature.index), edges: [] },
    partition: {
      communities: Array.map(communities, (members, id) => ({ id, members })),
      resolution: 0.1,
      stability: 1,
    },
  };
};

const namingFixture = ({
  communities,
  membersPerCommunity = 3,
  channelName = roomName,
}: FixtureOptions) =>
  stageFixture({
    channels: Array.makeBy(communities * membersPerCommunity, (index) =>
      channel(index, {
        name: channelName(Math.floor(index / membersPerCommunity), index % membersPerCommunity),
      }),
    ),
    people: ["U1"],
    communities: Array.makeBy(communities, (id) =>
      Array.makeBy(membersPerCommunity, (offset) => id * membersPerCommunity + offset),
    ),
  });

const EVERYONE = Array.makeBy(20, (position) => `U${position}`);

const PAYMENTS_TEAM = Array.take(EVERYONE, 4);

const companyWideFixture = () =>
  stageFixture({
    channels: [
      channel(0, { name: "general", isGeneral: true, memberSourceIds: EVERYONE }),
      channel(1, { name: "announcements", memberSourceIds: EVERYONE }),
      channel(2, { name: "all-hands", memberSourceIds: EVERYONE }),
      channel(3, { name: "town-hall", memberSourceIds: EVERYONE }),
      channel(4, { name: "company-wins", memberSourceIds: EVERYONE }),
      channel(5, { name: "payments-api", memberSourceIds: PAYMENTS_TEAM }),
      channel(6, { name: "payments-web", memberSourceIds: PAYMENTS_TEAM }),
      channel(7, { name: "payments-oncall", memberSourceIds: PAYMENTS_TEAM }),
    ],
    people: EVERYONE,
    communities: [
      [1, 2, 3],
      [4, 5, 6, 7],
    ],
  });

const workspaceData = (prompt: string) => prompt.slice(prompt.indexOf("<workspace_data>"));

describe("runNamingStage", () => {
  it.effect("names communities in concurrent batches and sums every call cost", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          Effect.gen(function* () {
            fake.inFlight += 1;
            fake.maxInFlight = Math.max(fake.maxInFlight, fake.inFlight);

            yield* Effect.yieldNow();

            fake.inFlight -= 1;

            return yield* answerAll(communityIds);
          }),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 80 }));
      const namingCalls = callsNamed("circle_naming");

      expect(namingCalls).toHaveLength(10);
      expect(Array.every(namingCalls, (call) => promptCommunityIds(call.prompt).length <= 8)).toBe(
        true,
      );
      expect(fake.maxInFlight).toBe(CHAT_IMPORT_GROUPING_NAMING_CONCURRENCY);
      expect(namingCalls[0].sessionId).toBe(`slack-grouping-${IMPORT_ID}`);
      expect(namingCalls[0].observability.spanName).toBe("slack_grouping_naming");
      expect(namingCalls[0].observability.prompt?.version).toBe(GROUPING_PROMPT_VERSION);
      expect(callsNamed("circle_review")).toHaveLength(1);
      expect(
        Array.sort(
          Array.map(naming.circles, (named) => named.communityId),
          Order.number,
        ),
      ).toEqual(Array.range(0, 79));
      expect(naming.model).toBe(MODEL);
      expect(naming.costUsd).toBeCloseTo(10 * 0.01 + 0.02);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps only the first answer for each community in the batch", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: () =>
          reply({
            circles: [
              circle(0, { name: "First" }),
              circle(0, { name: "Second" }),
              circle(1),
              circle(99),
            ],
          }),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 2 }));

      expect(naming.circles).toEqual([circle(0, { name: "First" }), circle(1)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries malformed and truncated output twice before succeeding", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          Effect.suspend(() => {
            const attempt = callsNamed("circle_naming").length;

            if (attempt === 1) return failure("malformed");
            if (attempt === 2) return failure("truncated");

            return answerAll(communityIds);
          }),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 1 }));

      expect(callsNamed("circle_naming")).toHaveLength(3);
      expect(naming.circles).toEqual([circle(0)]);
      expect(callsNamed("circle_review")).toHaveLength(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries transport failures with backoff", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          callsNamed("circle_naming").length === 1 ? failure("transport") : answerAll(communityIds),
      });

      const fiber = yield* Effect.fork(runNamingStage(namingFixture({ communities: 1 })));

      yield* TestClock.adjust("5 seconds");

      const naming = yield* Fiber.join(fiber);

      expect(callsNamed("circle_naming")).toHaveLength(2);
      expect(naming.circles).toEqual([circle(0)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names a batch that keeps failing from its channels and leaves the cost unknown", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          communityIds.includes(0) ? failure("malformed") : answerAll(communityIds),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 16 }));
      const failedCalls = Array.filter(callsNamed("circle_naming"), (call) =>
        promptCommunityIds(call.prompt).includes(0),
      );
      const fallbacks = Array.filter(naming.circles, (named) => named.emoji === FALLBACK_EMOJI);

      expect(failedCalls).toHaveLength(3);
      expect(Array.map(naming.circles, (named) => named.communityId)).toEqual([
        ...Array.range(8, 15),
        ...Array.range(0, 7),
      ]);
      expect(Array.map(fallbacks, (named) => named.communityId)).toEqual(Array.range(0, 7));
      expect(Array.every(fallbacks, (named) => !named.coherent && named.name.length > 0)).toBe(
        true,
      );
      expect(naming.costUsd).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("gives a failed batch deterministic names, emoji and descriptions", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: () => failure("malformed") });

      const naming = yield* runNamingStage(
        namingFixture({
          communities: 2,
          channelName: (community, member) =>
            `${community === 0 ? "payments" : "mobile"}-${["api", "web", "oncall"][member]}`,
        }),
      );

      expect(naming.circles).toEqual([
        {
          communityId: 0,
          name: "Payments",
          emoji: FALLBACK_EMOJI,
          description: "",
          kind: "team",
          coherent: false,
        },
        {
          communityId: 1,
          name: "Mobile",
          emoji: FALLBACK_EMOJI,
          description: "",
          kind: "team",
          coherent: false,
        },
      ]);
      expect(callsNamed("circle_review")).toHaveLength(1);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("retries a batch that names none of its communities as malformed output", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          callsNamed("circle_naming").length < 3 ? reply({ circles: [] }) : answerAll(communityIds),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 1 }));

      expect(callsNamed("circle_naming")).toHaveLength(3);
      expect(naming.circles).toEqual([circle(0)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back to channel names when a batch never names its communities", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: () => reply({ circles: [circle(99)] }) });

      const naming = yield* runNamingStage(namingFixture({ communities: 1 }));

      expect(callsNamed("circle_naming")).toHaveLength(3);
      expect(naming.circles).toEqual([
        expect.objectContaining({ communityId: 0, emoji: FALLBACK_EMOJI, coherent: false }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("ignores a model answer with an empty name and falls back for that community", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          reply({
            circles: Array.map(communityIds, (communityId) =>
              circle(communityId, { name: communityId === 1 ? "  " : `Circle ${communityId}` }),
            ),
          }),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 2 }));

      expect(naming.circles).toEqual([
        circle(0),
        expect.objectContaining({ communityId: 1, emoji: FALLBACK_EMOJI }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks once more for the communities a batch left unnamed", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          communityIds.length === 3 ? answerAll([0]) : answerAll(communityIds),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 3 }));
      const [, followUp] = callsNamed("circle_naming");

      expect(callsNamed("circle_naming")).toHaveLength(2);
      expect(promptCommunityIds(followUp?.prompt ?? "")).toEqual([1, 2]);
      expect(naming.circles).toEqual([circle(0), circle(1), circle(2)]);
      expect(naming.costUsd).toBeCloseTo(2 * 0.01 + 0.02);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("falls back for the communities the follow-up leaves unnamed", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: () => answerAll([0]) });

      const naming = yield* runNamingStage(namingFixture({ communities: 3 }));

      expect(callsNamed("circle_naming")).toHaveLength(2);
      expect(naming.circles).toEqual([
        circle(0),
        expect.objectContaining({ communityId: 1, emoji: FALLBACK_EMOJI }),
        expect.objectContaining({ communityId: 2, emoji: FALLBACK_EMOJI }),
      ]);
      expect(naming.costUsd).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("does not retry a request the provider rejected and names it from its channels", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: () => failure("rejected") });

      const naming = yield* runNamingStage(namingFixture({ communities: 1 }));

      expect(callsNamed("circle_naming")).toHaveLength(1);
      expect(naming.circles).toEqual([
        expect.objectContaining({ communityId: 0, emoji: FALLBACK_EMOJI }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("still names every community when every naming batch fails", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: () => failure("malformed"),
        review: () => failure("malformed"),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 9 }));

      expect(Array.map(naming.circles, (named) => named.communityId)).toEqual(Array.range(0, 8));
      expect(Array.every(naming.circles, (named) => named.emoji === FALLBACK_EMOJI)).toBe(true);
      expect(naming.review).toEqual({ merges: [], renames: [] });
      expect(naming.costUsd).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("reviews every named circle, incoherent ones included, with five channel names", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: (communityIds) =>
          reply({
            circles: Array.map(communityIds, (communityId) =>
              circle(communityId, { coherent: communityId !== 2 }),
            ),
          }),
        review: () => reply({ merges: [{ keep: 0, absorb: 1 }], renames: [] }, 0.02),
      });

      const naming = yield* runNamingStage(
        namingFixture({ communities: 3, membersPerCommunity: 6 }),
      );
      const [reviewCall] = callsNamed("circle_review");

      expect(reviewCall.prompt).toContain("#0 | Circle 0");
      expect(reviewCall.prompt).toContain("#1 | Circle 1");
      expect(reviewCall.prompt).toContain("#2 | Circle 2");
      expect(reviewCall.prompt).toContain("team0-room0, team0-room1, team0-room2, team0-room3");
      expect(reviewCall.prompt).toContain("team0-room4");
      expect(reviewCall.prompt).not.toContain("team0-room5");
      expect(reviewCall.observability.spanName).toBe("slack_grouping_review");
      expect(naming.review).toEqual({ merges: [{ keep: 0, absorb: 1 }], renames: [] });
      expect(naming.circles).toHaveLength(3);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the named circles when the review fails", () =>
    Effect.gen(function* () {
      yield* respondWith({
        naming: answerAll,
        review: () => failure("malformed"),
      });

      const naming = yield* runNamingStage(namingFixture({ communities: 2 }));

      expect(callsNamed("circle_review")).toHaveLength(3);
      expect(naming.circles).toEqual([circle(0), circle(1)]);
      expect(naming.review).toEqual({ merges: [], renames: [] });
      expect(naming.costUsd).toBeNull();
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("names a community from the channels that stay out of General", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: answerAll });

      const naming = yield* runNamingStage(companyWideFixture());
      const [namingCall] = callsNamed("circle_naming");
      const data = workspaceData(namingCall.prompt);

      expect(callsNamed("circle_naming")).toHaveLength(1);
      expect(promptCommunityIds(namingCall.prompt)).toEqual([1]);
      expect(data).toContain("#1 (3 channels)\npayments-api | 3 members");
      Array.forEach(["announcements", "all-hands", "town-hall", "company-wins"], (name) => {
        expect(data).not.toContain(name);
      });
      expect(naming.circles).toEqual([circle(1)]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("builds a fallback name from the channels that stay out of General", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: () => failure("rejected") });

      const naming = yield* runNamingStage(companyWideFixture());

      expect(naming.circles).toEqual([
        expect.objectContaining({ communityId: 1, name: "Payments", emoji: FALLBACK_EMOJI }),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("returns an empty naming without model calls when no community is large enough", () =>
    Effect.gen(function* () {
      yield* respondWith({ naming: answerAll });

      const naming = yield* runNamingStage(
        namingFixture({ communities: 2, membersPerCommunity: 2 }),
      );

      expect(fake.calls).toEqual([]);
      expect(naming).toEqual({
        circles: [],
        review: { merges: [], renames: [] },
        model: MODEL,
        costUsd: 0,
      });
    }).pipe(Effect.provide(testLayer)),
  );
});
