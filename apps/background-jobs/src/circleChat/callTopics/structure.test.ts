import type { CallSummary } from "@reintersect/calls";
import type { ConversationChangeSource } from "@reintersect/effect/schema/circleChat";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { CALL_SUMMARY_SCHEMA_VERSION } from "@reintersect/calls";
import {
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { PosthogTest } from "@reintersect/effect/test";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer } from "effect";
import { seedCall } from "#calls/callTestFixtures";
import { scheduleCallTopics } from "#circleChat/callTopics/schedule";
import { structureCallTopics } from "#circleChat/callTopics/structure";
import { DormantCardSearch } from "#circleChat/load/retrieval";
import { CircleChatSchedulingLive } from "#circleChat/schedulingLive";
import { startChatConversation } from "#circleChat/status/testFixtures";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const SUMMARY_AT = Date.parse("2026-10-10T10:20:00.000Z");

const SUMMARY: CallSummary = {
  schemaVersion: CALL_SUMMARY_SCHEMA_VERSION,
  headline: "Pricing page ships Friday",
  overview: { text: "The circle agreed the pricing page date.", cites: ["s1"] },
  purposes: ["decide"],
  counterpart: null,
  nextSteps: [],
  topics: [
    {
      title: "Pricing page launch",
      purpose: "decide",
      items: [
        { _tag: "agreement", text: "The pricing page ships on Friday.", cites: ["s1"] },
        { _tag: "point", text: "Copy is ready.", details: [], cites: ["s2"] },
      ],
    },
    {
      title: "Rollout plan",
      purpose: "sync",
      items: [
        { _tag: "point", text: "Roll out to design partners first.", details: [], cites: ["s3"] },
      ],
    },
  ],
};

const searchLayer = (matchedPostId: () => string) =>
  Layer.succeed(
    DormantCardSearch,
    new DormantCardSearch({
      search: () =>
        Effect.sync(() => [
          { messageId: "topic-0", postId: matchedPostId(), score: 0.93 },
          { messageId: "topic-1", postId: matchedPostId(), score: 0.41 },
        ]),
    }),
  );

const matched = { postId: "" };

const testLayer = Layer.mergeAll(
  createAllDbsLayer({ seed: true }),
  Layer.mergeAll(CircleChatSchedulingLive, SearchSyncSchedulerLive).pipe(
    Layer.provideMerge(BackgroundJobsTestLayer),
  ),
  searchLayer(() => matched.postId),
);

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const summarizedCall = Effect.fn("test.summarizedCall")(function* (summary: CallSummary) {
  const db = yield* PrismaService;

  const callId = createId();

  yield* seedCall({ callId, processingStatus: "ready" });
  yield* db.call.update({
    where: { id: callId },
    data: { summary, summaryTranscriptVersion: 0, summaryAt: new Date(SUMMARY_AT) },
  });

  return callId;
});

interface MeetingInConversationOptions {
  readonly summary?: CallSummary;
  readonly titleText: string;
  readonly titleSource: ConversationChangeSource;
}

const meetingInConversation = Effect.fn("test.meetingInConversation")(function* ({
  summary = SUMMARY,
  titleText,
  titleSource,
}: MeetingInConversationOptions) {
  const db = yield* PrismaService;

  const callId = yield* summarizedCall(summary);
  const postId = `${callId}-post`;

  yield* db.conversationCard.create({
    data: { id: postId, teamId: ALL_HANDS_TEAM_ID, titleText, titleSource },
  });

  return { callId, postId };
});

const leadTopicPost = Effect.fn("test.leadTopicPost")(function* (callId: string) {
  const db = yield* PrismaService;

  const event = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
    where: { callId, kind: "callTopic", callTopicIndex: 0 },
    select: { rootPostId: true },
  });

  return event.rootPostId;
});

const conversationTitle = Effect.fn("test.conversationTitle")(function* (postId: string) {
  const db = yield* PrismaService;

  return yield* db.conversationCard.findUniqueOrThrow({
    where: { id: postId },
    select: { titleText: true, titleSource: true, post: { select: { aiGeneratedTitle: true } } },
  });
});

describe("structureCallTopics", () => {
  it.effect(
    "attaches a matching topic, starts a conversation for the rest and flips agreed items",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const callId = yield* summarizedCall(SUMMARY);
        const payload = { teamId: ALL_HANDS_TEAM_ID, callId, transcriptVersion: 0 };

        const first = yield* structureCallTopics(payload);
        const second = yield* structureCallTopics(payload);

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callTopic" },
          select: { rootPostId: true, callTopicIndex: true },
          orderBy: { callTopicIndex: "asc" },
        });
        const started = events[1]?.rootPostId ?? "";
        const card = yield* db.conversationCard.findUniqueOrThrow({ where: { id: started } });
        const jobs = yield* scheduled.getScheduledJobs;
        const captured = yield* posthog.getCapturedEvents;

        expect(first).toEqual({ topics: 2, created: 1 });
        expect(second).toEqual({ topics: 2, created: 0 });
        expect(events).toEqual([
          { rootPostId: matched.postId, callTopicIndex: 0 },
          { rootPostId: started, callTopicIndex: 1 },
        ]);
        expect(card).toMatchObject({ titleText: "Rollout plan", titleSource: "machine" });
        expect(
          jobs.filter(({ jobId }) => jobId === "apply-conversation-status-event"),
        ).toMatchObject([
          {
            idempotencyKey: `${matched.postId}-call-${callId}-t0-0-0`,
            payload: {
              postId: matched.postId,
              atMs: SUMMARY_AT,
              event: {
                _tag: "CallAgreedItem",
                callId,
                itemId: "t0-0-0",
                statement: "The pricing page ships on Friday.",
              },
            },
          },
          { idempotencyKey: `${matched.postId}-call-${callId}-t0-0-0` },
        ]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_conversation_started"),
        ).toMatchObject([
          {
            properties: expect.objectContaining({ conversation_id: started, pass: "call_topics" }),
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "turns an open ask to an outside person into a wait on the conversation its topic landed in",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const callId = yield* summarizedCall(SUMMARY);
        const person = yield* db.person.create({
          data: {
            organizationId: REINTERSECT_ORG_ID,
            kind: "external",
            name: "Sam Lee",
            normalizedName: "sam lee",
            email: `sam-${callId}@northwind.test`,
          },
        });

        yield* db.callLiveItem.createMany({
          data: [
            {
              id: `${callId}_ask_3_${person.id}`,
              callId,
              kind: "ask",
              text: "Send the design partner list",
              quote: "Sam, can you send the design partner list?",
              speakerParticipantId: `${callId}-member`,
              addresseePersonId: person.id,
              transcriptVersion: 0,
              segmentSeq: 3,
              atMs: 30_000,
            },
            {
              id: `${callId}_ask_2_none`,
              callId,
              kind: "ask",
              text: "Pull the pricing copy",
              quote: "Can someone pull the pricing copy?",
              speakerParticipantId: `${callId}-member`,
              transcriptVersion: 0,
              segmentSeq: 2,
              atMs: 20_000,
            },
          ],
        });

        yield* structureCallTopics({ teamId: ALL_HANDS_TEAM_ID, callId, transcriptVersion: 0 });
        yield* structureCallTopics({ teamId: ALL_HANDS_TEAM_ID, callId, transcriptVersion: 0 });

        const started = yield* db.teamMessageBoardPostEvent.findFirstOrThrow({
          where: { callId, kind: "callTopic", callTopicIndex: 1 },
          select: { rootPostId: true },
        });
        const waits = yield* db.conversationExternalWait.findMany({
          where: { personId: person.id },
          select: { postId: true, why: true, source: true, sourceRef: true, resolvedAt: true },
        });

        expect(waits).toEqual([
          {
            postId: started.rootPostId,
            why: "Send the design partner list",
            source: "call",
            sourceRef: `${callId}:3`,
            resolvedAt: null,
          },
        ]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files the first topic into the meeting's own conversation and titles it from the headline",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;
        const posthog = yield* PosthogTest;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const { callId, postId } = yield* meetingInConversation({
          titleText: "",
          titleSource: "machine",
        });

        const payload = { teamId: ALL_HANDS_TEAM_ID, callId, transcriptVersion: 0 };

        const first = yield* structureCallTopics(payload);
        const second = yield* structureCallTopics(payload);

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callTopic" },
          select: { rootPostId: true, callTopicIndex: true },
          orderBy: { callTopicIndex: "asc" },
        });
        const started = events[1]?.rootPostId ?? "";
        const title = yield* conversationTitle(postId);
        const jobs = yield* scheduled.getScheduledJobs;
        const captured = yield* posthog.getCapturedEvents;

        expect(first).toEqual({ topics: 2, created: 1 });
        expect(second).toEqual({ topics: 2, created: 0 });
        expect(events).toEqual([
          { rootPostId: postId, callTopicIndex: 0 },
          { rootPostId: started, callTopicIndex: 1 },
        ]);
        expect([postId, matched.postId]).not.toContain(started);
        expect(title).toEqual({
          titleText: "Pricing page ships Friday",
          titleSource: "machine",
          post: { aiGeneratedTitle: "Pricing page ships Friday" },
        });
        expect(
          jobs
            .filter(({ jobId }) => jobId === "sync-post-to-meilisearch")
            .map((job) => job.payload),
        ).toEqual(expect.arrayContaining([{ postId: started }, { postId }]));
        expect(
          jobs.filter(({ jobId }) => jobId === "apply-conversation-status-event"),
        ).toMatchObject([
          {
            idempotencyKey: `${postId}-call-${callId}-t0-0-0`,
            payload: { postId, event: { _tag: "CallAgreedItem", callId, itemId: "t0-0-0" } },
          },
          { idempotencyKey: `${postId}-call-${callId}-t0-0-0` },
        ]);
        expect(
          captured.filter(({ event }) => event === "circle_chat_conversation_started"),
        ).toMatchObject([{ properties: expect.objectContaining({ conversation_id: started }) }]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "plans the first topic as before when the conversation had messages before the call",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const { callId, postId } = yield* meetingInConversation({
          titleText: "",
          titleSource: "machine",
        });
        const call = yield* db.call.findUniqueOrThrow({
          where: { id: callId },
          select: { createdAt: true },
        });

        yield* db.teamMessageBoardPostComment.create({
          data: {
            id: createId(),
            postId,
            teamId: ALL_HANDS_TEAM_ID,
            content: textDocument("Can we talk hiring before the launch?"),
            authorId: BRUNO_MEMBER_ID,
            filing: "explicit",
            createdAt: new Date(call.createdAt.getTime() - 60_000),
          },
        });

        const result = yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId,
          transcriptVersion: 0,
        });

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callTopic" },
          select: { rootPostId: true, callTopicIndex: true },
          orderBy: { callTopicIndex: "asc" },
        });
        const started = events[1]?.rootPostId ?? "";

        expect(result).toEqual({ topics: 2, created: 1 });
        expect(events).toEqual([
          { rootPostId: matched.postId, callTopicIndex: 0 },
          { rootPostId: started, callTopicIndex: 1 },
        ]);
        expect([postId, matched.postId]).not.toContain(started);
        expect(yield* conversationTitle(postId)).toEqual({
          titleText: "Pricing page ships Friday",
          titleSource: "machine",
          post: { aiGeneratedTitle: "Pricing page ships Friday" },
        });
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files the first topic home but keeps a title a person typed, and keeps a machine title",
    () =>
      Effect.gen(function* () {
        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const named = yield* meetingInConversation({
          titleText: "Launch sync",
          titleSource: "person",
        });
        const titled = yield* meetingInConversation({
          titleText: "Pricing review",
          titleSource: "machine",
        });

        yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: named.callId,
          transcriptVersion: 0,
        });
        yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: titled.callId,
          transcriptVersion: 0,
        });

        expect(yield* leadTopicPost(named.callId)).toBe(named.postId);
        expect(yield* leadTopicPost(titled.callId)).toBe(titled.postId);
        expect(yield* conversationTitle(named.postId)).toEqual({
          titleText: "Launch sync",
          titleSource: "person",
          post: { aiGeneratedTitle: null },
        });
        expect(yield* conversationTitle(titled.postId)).toEqual({
          titleText: "Pricing review",
          titleSource: "machine",
          post: { aiGeneratedTitle: null },
        });
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "titles the meeting's own conversation when the summary has no topics",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const { callId, postId } = yield* meetingInConversation({
          summary: { ...SUMMARY, topics: [] },
          titleText: " ",
          titleSource: "machine",
        });

        const result = yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId,
          transcriptVersion: 0,
        });

        const events = yield* db.teamMessageBoardPostEvent.count({
          where: { callId, kind: "callTopic" },
        });

        expect(result).toEqual({ topics: 0, created: 0 });
        expect(events).toBe(0);
        expect(yield* conversationTitle(postId)).toEqual({
          titleText: "Pricing page ships Friday",
          titleSource: "machine",
          post: { aiGeneratedTitle: "Pricing page ships Friday" },
        });
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "fans out as before when the meeting's own conversation was merged or has no card",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const merged = yield* meetingInConversation({ titleText: "", titleSource: "machine" });
        const uncarded = yield* summarizedCall(SUMMARY);

        yield* db.teamMessageBoardPost.update({
          where: { id: merged.postId },
          data: { mergedIntoPostId: matched.postId },
        });

        const mergedResult = yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: merged.callId,
          transcriptVersion: 0,
        });
        const uncardedResult = yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: uncarded,
          transcriptVersion: 0,
        });

        const rollouts = yield* db.teamMessageBoardPostEvent.findMany({
          where: {
            callId: { in: [merged.callId, uncarded] },
            kind: "callTopic",
            callTopicIndex: 1,
          },
          select: { rootPostId: true },
        });

        expect(mergedResult).toEqual({ topics: 2, created: 1 });
        expect(uncardedResult).toEqual({ topics: 2, created: 0 });
        expect(yield* leadTopicPost(merged.callId)).toBe(matched.postId);
        expect(yield* leadTopicPost(uncarded)).toBe(matched.postId);
        expect(rollouts).toHaveLength(2);
        expect(rollouts[0]?.rootPostId).toBe(rollouts[1]?.rootPostId);
        expect(yield* conversationTitle(merged.postId)).toEqual({
          titleText: "",
          titleSource: "machine",
          post: { aiGeneratedTitle: null },
        });
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "files a later meeting's topics into the conversations with their titles and indexes the new one",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const scheduled = yield* BackgroundJobsTest;

        matched.postId = yield* startChatConversation("when does the pricing page ship?");

        const analyticsDemo = yield* startChatConversation("Analytics Demo");
        const launchSupportHours = yield* startChatConversation("Launch Support Hours");
        const callId = yield* summarizedCall({
          ...SUMMARY,
          headline: "Planning the November launch and team off-site",
          topics: [
            {
              title: "Analytics Demo",
              purpose: "sync",
              items: [
                {
                  _tag: "agreement",
                  text: "Schedule the dashboard demo for the week after launch.",
                  cites: ["s1"],
                },
              ],
            },
            {
              title: "Launch Support Hours",
              purpose: "sync",
              items: [
                {
                  _tag: "point",
                  text: "Extend support hours to 10PM eastern for launch week.",
                  details: [],
                  cites: ["s2"],
                },
              ],
            },
            {
              title: "Vendor Contract",
              purpose: "sync",
              items: [
                {
                  _tag: "point",
                  text: "Legal flagged the cancellation clause in the vendor contract draft.",
                  details: [],
                  cites: ["s3"],
                },
              ],
            },
          ],
        });

        const result = yield* structureCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId,
          transcriptVersion: 0,
        });

        const events = yield* db.teamMessageBoardPostEvent.findMany({
          where: { callId, kind: "callTopic" },
          select: { rootPostId: true, callTopicIndex: true },
          orderBy: { callTopicIndex: "asc" },
        });
        const started = events[2]?.rootPostId ?? "";
        const jobs = yield* scheduled.getScheduledJobs;

        expect(result).toEqual({ topics: 3, created: 1 });
        expect(events).toEqual([
          { rootPostId: analyticsDemo, callTopicIndex: 0 },
          { rootPostId: launchSupportHours, callTopicIndex: 1 },
          { rootPostId: started, callTopicIndex: 2 },
        ]);
        expect([matched.postId, analyticsDemo, launchSupportHours]).not.toContain(started);
        expect(
          jobs
            .filter(({ jobId }) => jobId === "sync-post-to-meilisearch")
            .map(({ payload }) => payload),
        ).toEqual([{ postId: started }]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
    { timeout: 60_000 },
  );

  it.effect(
    "schedules the job once a chat circle's call summary is ready",
    () =>
      Effect.gen(function* () {
        const scheduled = yield* BackgroundJobsTest;

        yield* scheduleCallTopics({
          teamId: ALL_HANDS_TEAM_ID,
          callId: "call-1",
          transcriptVersion: 2,
        });

        expect(yield* scheduled.getScheduledJobs).toEqual([
          expect.objectContaining({
            jobId: "structure-call-topics",
            idempotencyKey: "call-1-2",
            payload: { teamId: ALL_HANDS_TEAM_ID, callId: "call-1", transcriptVersion: 2 },
          }),
        ]);
      }).pipe(Effect.provide(testLayer)),
    { timeout: 60_000 },
  );
});
