import { OpenRouterClient } from "@effect/ai-openrouter";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { AiObservabilityTestLayer, PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { BRUNO_MEMBER_ID, createAllDbsLayer } from "@reintersect/zero/test";
import {
  Array,
  ConfigProvider,
  Context,
  Effect,
  Layer,
  Option,
  Order,
  Redacted,
  Ref,
  TestClock,
} from "effect";
import { CircleTimelineWriter } from "#circleTimeline/writer";
import { retitleChatConversation } from "#connect/chat/title";
import {
  CONNECTION_ID,
  HOST_PEER_ID,
  SLACK_PEER_ID,
  seedConnection,
  TARGET_PEER_ID,
} from "#connect/testFixtures";
import { ConnectSlackTitle } from "#jobs/connectSlackTitle";
import { SearchSyncScheduler } from "#services/searchSync";

const NOW = Date.parse("2026-09-28T12:00:00.000Z");
const PROVISIONAL = "Shipping on Thursday.";
const GENERATED = "Shipping Thursday, docs are ready";

const tsAt = (minutesAgo: number) => `${Math.floor((NOW - minutesAgo * 60_000) / 1000)}.000100`;

const ANCHOR_TS = tsAt(5);
const MEMBER_TS = tsAt(4);

const COPIES = [
  { peerId: HOST_PEER_ID, teamId: "connect-host-team", postId: "shipping-host-copy" },
  { peerId: TARGET_PEER_ID, teamId: "connect-peer-team", postId: "shipping-peer-copy" },
] as const;

class ModelReplies extends Context.Tag("test/slackTitle/ModelReplies")<
  ModelReplies,
  Ref.Ref<ReadonlyArray<string>>
>() {}

class ModelRequests extends Context.Tag("test/slackTitle/ModelRequests")<
  ModelRequests,
  Ref.Ref<ReadonlyArray<string>>
>() {}

class ScheduledSyncs extends Context.Tag("test/slackTitle/ScheduledSyncs")<
  ScheduledSyncs,
  Ref.Ref<ReadonlyArray<string>>
>() {}

const completion = (count: number, title: string) =>
  new Response(
    JSON.stringify({
      id: `gen-${count}`,
      model: "openai/gpt-6-luna",
      object: "chat.completion",
      created: 1_700_000_000,
      choices: [
        {
          index: 0,
          finish_reason: "stop",
          message: { role: "assistant", content: JSON.stringify({ title }) },
        },
      ],
      usage: { prompt_tokens: 300, completion_tokens: 10, total_tokens: 310 },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );

const rejected = () =>
  new Response(JSON.stringify({ error: { code: 400, message: "no" } }), {
    status: 400,
    headers: { "content-type": "application/json" },
  });

const ScriptedModel = Layer.effect(
  HttpClient.HttpClient,
  Effect.gen(function* () {
    const replies = yield* ModelReplies;
    const requests = yield* ModelRequests;

    return HttpClient.make((request: HttpClientRequest.HttpClientRequest) =>
      Effect.gen(function* () {
        const sent = yield* Ref.updateAndGet(
          requests,
          Array.append(
            request.body._tag === "Uint8Array" ? new TextDecoder().decode(request.body.body) : "",
          ),
        );
        const reply = Array.get(yield* Ref.get(replies), sent.length - 1);

        return HttpClientResponse.fromWeb(
          request,
          Option.match(reply, {
            onNone: rejected,
            onSome: (title) => completion(sent.length, title),
          }),
        );
      }),
    );
  }),
);

const SearchSyncStub = Layer.effect(
  SearchSyncScheduler,
  Effect.map(ScheduledSyncs, (syncs) => ({
    scheduleAgentConversationMessagesSync: () => Effect.void,
    schedulePostSync: (postId: string) => Ref.update(syncs, Array.append(postId)),
    schedulePostDecisionSync: () => Effect.void,
    scheduleMemorySync: () => Effect.void,
    scheduleMemoriesSync: () => Effect.void,
    scheduleAssetSync: () => Effect.void,
    scheduleCallTranscriptSync: () => Effect.void,
    scheduleLinkSync: () => Effect.void,
  })),
);

const testLayer = Layer.mergeAll(
  OpenRouterClient.layer({ apiKey: Redacted.make("test-key") }).pipe(Layer.provide(ScriptedModel)),
  SearchSyncStub,
  AiObservabilityTestLayer,
  CircleTimelineWriter.DefaultWithoutDependencies,
).pipe(
  Layer.provideMerge(
    Layer.mergeAll(
      Layer.effect(ModelReplies, Ref.make<ReadonlyArray<string>>([])),
      Layer.effect(ModelRequests, Ref.make<ReadonlyArray<string>>([])),
      Layer.effect(ScheduledSyncs, Ref.make<ReadonlyArray<string>>([])),
    ),
  ),
  Layer.provideMerge(createAllDbsLayer({ seed: true })),
);

const setupAt = (time: number) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    yield* TestClock.setTime(time);
    yield* seedConnection;

    const aaron = yield* db.actor.create({
      data: {
        kind: "external",
        sourcePeerId: SLACK_PEER_ID,
        externalUserId: "U1",
        displayName: "Aaron",
      },
    });
    const object = yield* db.connectObject.create({
      data: {
        connectionId: CONNECTION_ID,
        originPeerId: SLACK_PEER_ID,
        originRowId: ANCHOR_TS,
        kind: "post",
      },
    });

    yield* db.connectReplica.create({
      data: {
        objectId: object.id,
        peerId: SLACK_PEER_ID,
        chatMessageId: ANCHOR_TS,
        chatAnchorId: ANCHOR_TS,
        burstState: {
          anchorId: ANCHOR_TS,
          memberIds: [ANCHOR_TS, MEMBER_TS],
          openUntil: new Date(NOW + 5 * 60_000).toISOString(),
          title: PROVISIONAL,
          acknowledged: true,
        },
      },
    });
    yield* Effect.forEach(
      COPIES,
      ({ peerId, teamId, postId }) =>
        Effect.gen(function* () {
          yield* db.teamMessageBoardPost.create({
            data: {
              id: postId,
              teamId,
              authorId: aaron.id,
              title: textDocument(PROVISIONAL),
              content: textDocument("Shipping on Thursday. Anyone around?"),
              createdAt: new Date(NOW - 5 * 60_000),
            },
          });
          yield* db.teamMessageBoardPostComment.create({
            data: {
              postId,
              authorId: aaron.id,
              content: textDocument("The docs are ready too."),
              createdAt: new Date(NOW - 4 * 60_000),
            },
          });
          yield* db.connectReplica.create({ data: { objectId: object.id, peerId, postId } });
        }),
      { discard: true },
    );

    return { objectId: object.id, aaronId: aaron.id };
  });

const setup = setupAt(NOW);

const titles = Effect.flatMap(PrismaService, (db) =>
  Effect.forEach(COPIES, ({ postId }) =>
    db.teamMessageBoardPost
      .findUniqueOrThrow({ where: { id: postId }, select: { title: true, editedAt: true } })
      .pipe(Effect.map(({ title, editedAt }) => ({ postId, title, editedAt }))),
  ),
);

const storedTitle = (objectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica
      .findUniqueOrThrow({
        where: { objectId_peerId: { objectId, peerId: SLACK_PEER_ID } },
        select: { burstState: true },
      })
      .pipe(Effect.map(({ burstState }) => burstState?.title)),
  );

const storedState = (objectId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.connectReplica
      .findUniqueOrThrow({
        where: { objectId_peerId: { objectId, peerId: SLACK_PEER_ID } },
        select: { burstState: true },
      })
      .pipe(Effect.map(({ burstState }) => burstState)),
  );

const markTitled = (objectId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    const anchor = yield* db.connectReplica.findUniqueOrThrow({
      where: { objectId_peerId: { objectId, peerId: SLACK_PEER_ID } },
      select: { id: true, burstState: true },
    });

    yield* Effect.transposeMapOption(Option.fromNullable(anchor.burstState), (state) =>
      db.connectReplica.update({
        where: { id: anchor.id },
        data: { burstState: { ...state, titled: true } },
      }),
    );
  });

const setReplies = (replies: ReadonlyArray<string>) =>
  Effect.flatMap(ModelReplies, (ref) => Ref.set(ref, replies));

const modelRequests = Effect.flatMap(ModelRequests, Ref.get);

describe("connect-slack-title", () => {
  it.effect("renames every copy the system titled once the burst has been quiet", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { objectId } = yield* setup;

      yield* setReplies([GENERATED]);

      const deliveriesBefore = yield* db.connectDelivery.count({});

      yield* ConnectSlackTitle.run({ objectId }, Option.none());

      const [request] = yield* modelRequests;
      const generations = yield* Effect.flatMap(
        PosthogTest,
        (posthog) => posthog.getCapturedAiEvents,
      );

      expect(yield* titles).toEqual([
        { postId: "shipping-host-copy", title: textDocument(GENERATED), editedAt: null },
        { postId: "shipping-peer-copy", title: textDocument(GENERATED), editedAt: null },
      ]);
      expect(yield* storedTitle(objectId)).toBe(GENERATED);
      expect(yield* db.connectDelivery.count({})).toBe(deliveriesBefore);
      expect(Array.sort(yield* Effect.flatMap(ScheduledSyncs, Ref.get), Order.string)).toEqual([
        "shipping-host-copy",
        "shipping-peer-copy",
      ]);
      expect(request).toContain("Shipping on Thursday. Anyone around?");
      expect(request).toContain("The docs are ready too.");
      expect(request).toContain("#C123");
      expect(generations).toHaveLength(1);
      expect(generations[0]?.properties).toHaveProperty("$ai_input");
      expect(generations[0]?.properties).toHaveProperty("$ai_output_choices");
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("waits while the burst is still growing", () =>
    Effect.gen(function* () {
      const { objectId } = yield* setupAt(NOW - 3 * 60_000);

      yield* setReplies([GENERATED]);

      const outcome = yield* retitleChatConversation(objectId);

      expect(outcome).toBe("unsettled");
      expect(yield* modelRequests).toEqual([]);
      expect(Array.map(yield* titles, ({ title }) => title)).toEqual([
        textDocument(PROVISIONAL),
        textDocument(PROVISIONAL),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "never renames a titled conversation once someone on the Reintersect side replied",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { objectId } = yield* setup;

        yield* markTitled(objectId);
        yield* setReplies([GENERATED]);
        yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: "shipping-host-copy",
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("On it."),
          },
        });

        const outcome = yield* retitleChatConversation(objectId);

        expect(outcome).toBe("frozen");
        expect(yield* modelRequests).toEqual([]);
        expect(yield* storedTitle(objectId)).toBe(PROVISIONAL);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect(
    "gives a conversation its first title even after a Reintersect reply, then freezes",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { objectId } = yield* setup;

        yield* setReplies([GENERATED, "Thursday ship, docs and changelog ready"]);
        yield* db.teamMessageBoardPostComment.create({
          data: {
            postId: "shipping-host-copy",
            authorId: BRUNO_MEMBER_ID,
            content: textDocument("On it."),
          },
        });

        const first = yield* retitleChatConversation(objectId);
        const titledAfterFirst = Array.map(yield* titles, ({ title }) => title);
        const again = yield* retitleChatConversation(objectId);

        expect(first).toBe("renamed");
        expect(titledAfterFirst).toEqual([textDocument(GENERATED), textDocument(GENERATED)]);
        expect(again).toBe("frozen");
        expect(yield* modelRequests).toHaveLength(1);
        expect(yield* storedState(objectId)).toMatchObject({ title: GENERATED, titled: true });
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("asks again when the model only repeats the first message", () =>
    Effect.gen(function* () {
      const { objectId } = yield* setup;

      yield* setReplies(["Shipping on Thursday", "Thursday release, anyone around"]);

      const outcome = yield* retitleChatConversation(objectId);
      const requests = yield* modelRequests;

      expect(outcome).toBe("renamed");
      expect(requests).toHaveLength(2);
      expect(requests[1]).toContain("It repeated the first message");
      expect(Array.map(yield* titles, ({ title }) => title)).toEqual([
        textDocument("Thursday release, anyone around"),
        textDocument("Thursday release, anyone around"),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("leaves a copy a person renamed by hand alone", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { objectId } = yield* setup;

      yield* setReplies([GENERATED]);
      yield* db.teamMessageBoardPost.update({
        where: { id: "shipping-peer-copy" },
        data: { title: textDocument("Release plan") },
      });

      const outcome = yield* retitleChatConversation(objectId);

      expect(outcome).toBe("renamed");
      expect(Array.map(yield* titles, ({ title }) => title)).toEqual([
        textDocument(GENERATED),
        textDocument("Release plan"),
      ]);
      expect(yield* storedTitle(objectId)).toBe(GENERATED);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("renames again from its own title as the burst grows", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const { objectId, aaronId } = yield* setup;

      yield* setReplies([GENERATED, "Thursday ship, docs and changelog ready"]);
      yield* retitleChatConversation(objectId);

      const laterTs = tsAt(1);
      const anchor = yield* db.connectReplica.findUniqueOrThrow({
        where: { objectId_peerId: { objectId, peerId: SLACK_PEER_ID } },
        select: { id: true, burstState: true },
      });

      yield* db.connectReplica.update({
        where: { id: anchor.id },
        data: {
          burstState: {
            anchorId: ANCHOR_TS,
            memberIds: [ANCHOR_TS, MEMBER_TS, laterTs],
            openUntil: new Date(NOW + 5 * 60_000).toISOString(),
            title: anchor.burstState?.title ?? "",
            acknowledged: true,
          },
        },
      });
      yield* db.teamMessageBoardPostComment.create({
        data: {
          postId: "shipping-host-copy",
          authorId: aaronId,
          content: textDocument("The changelog is ready as well."),
          createdAt: new Date(NOW - 60_000),
        },
      });
      yield* TestClock.setTime(NOW + 2 * 60_000);

      const outcome = yield* retitleChatConversation(objectId);

      expect(outcome).toBe("renamed");
      expect(Array.map(yield* titles, ({ title }) => title)).toEqual([
        textDocument("Thursday ship, docs and changelog ready"),
        textDocument("Thursday ship, docs and changelog ready"),
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the provisional title when the model fails", () =>
    Effect.gen(function* () {
      const { objectId } = yield* setup;

      yield* setReplies([]);

      const outcome = yield* retitleChatConversation(objectId);

      expect(outcome).toBe("kept_provisional");
      expect(yield* modelRequests).toHaveLength(1);
      expect(Array.map(yield* titles, ({ title }) => title)).toEqual([
        textDocument(PROVISIONAL),
        textDocument(PROVISIONAL),
      ]);
      expect(yield* storedTitle(objectId)).toBe(PROVISIONAL);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("skips the model under Playwright", () =>
    Effect.gen(function* () {
      const { objectId } = yield* setup;

      yield* setReplies([GENERATED]);

      const outcome = yield* retitleChatConversation(objectId).pipe(
        Effect.withConfigProvider(ConfigProvider.fromMap(new Map([["IN_PLAYWRIGHT", "true"]]))),
      );

      expect(outcome).toBe("inactive");
      expect(yield* modelRequests).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
