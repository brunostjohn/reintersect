import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { createUlid } from "@reintersect/database/ulid";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect } from "effect";
import {
  storyMentionSignals,
  storyThreadEmptySignals,
  storyThreadFailedSignals,
  storyThreadReadySignals,
  storyUpdatedYourTextSignals,
} from "./stories";

const AT = Date.parse("2026-10-24T09:00:00.000Z");

const NO_CONTEXT = {};

interface SeedStoryOptions {
  readonly title?: string;
  readonly titleSource?: "machine" | "person";
  readonly archivedAt?: Date;
}

const seedStory = ({ title = "Mobile app", titleSource, archivedAt }: SeedStoryOptions = {}) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return yield* db.story.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        emoji: "📱",
        title,
        titleSource,
        archivedAt,
        createdByKind: "agent",
      },
      select: { id: true },
    });
  });

const seedSteer = (storyId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.storySteer.create({
      data: {
        organizationId: REINTERSECT_ORG_ID,
        storyId,
        kind: "edit",
        memberId: BRUNO_MEMBER_ID,
        blockId: "b1",
        afterText: "Ship it Monday with @Fabia.",
        createdAt: new Date(AT),
      },
      select: { id: true },
    }),
  );

const THREAD_BUILDERS = [
  { build: storyThreadReadySignals, kind: "story-thread-ready", reason: "storyWritten" },
  { build: storyThreadEmptySignals, kind: "story-thread-empty", reason: "storyNotFound" },
  { build: storyThreadFailedSignals, kind: "story-thread-failed", reason: "storyWriteFailed" },
] as const;

describe("story signal builders", () => {
  it.effect(
    "asks the mentioned reader to look, keyed and settled by the steer",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ titleSource: "person" });
        const steer = yield* seedSteer(story.id);

        const signals = yield* storyMentionSignals({
          payload: { steerId: steer.id },
          context: { actorId: BRUNO_MEMBER_ID },
          memberIds: [FABIA_MEMBER_ID],
        });

        expect(signals).toStrictEqual([
          {
            kind: "story-mention",
            organizationId: REINTERSECT_ORG_ID,
            context: {
              circleId: null,
              cardId: null,
              title: "Mobile app",
              titleByMachine: false,
              agentKind: null,
            },
            subject: { kind: "story", id: story.id },
            occurrenceKey: `storyMention:${steer.id}`,
            actorId: BRUNO_MEMBER_ID,
            occurredAt: AT,
            watchingMemberIds: [],
            audience: [
              {
                memberId: FABIA_MEMBER_ID,
                reason: "mentioned",
                tier: "needsYou",
                verb: null,
                target: null,
                readAt: null,
                repliedAt: null,
                request: { identity: `storyMention:${steer.id}`, mode: "exact" },
              },
            ],
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "tells each editor the writer changed their text, once per revision, with a machine title",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory();

        const signals = yield* storyUpdatedYourTextSignals({
          payload: { storyId: story.id, revisionId: "revision-1", activityId: createUlid(AT) },
          context: NO_CONTEXT,
          memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID],
        });

        expect(signals).toMatchObject([
          {
            kind: "story-agent-updated-your-text",
            subject: { kind: "story", id: story.id },
            occurrenceKey: `storyOverride:${story.id}:revision-1`,
            actorId: null,
            occurredAt: AT,
            context: { title: "Mobile app", titleByMachine: true, circleId: null },
            audience: [
              { memberId: BRUNO_MEMBER_ID, reason: "storyUpdated", tier: "worthKnowing" },
              { memberId: AUSTIN_MEMBER_ID, reason: "storyUpdated", tier: "worthKnowing" },
            ],
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "tells the requester how Find a thread went, keyed by when the attempt settled",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ title: "" });

        const signals = yield* Effect.forEach(THREAD_BUILDERS, ({ build }) =>
          build({
            payload: { storyId: story.id, notifiedAt: AT },
            context: NO_CONTEXT,
            memberIds: [FABIA_MEMBER_ID],
          }),
        );

        expect(signals).toStrictEqual(
          Array.map(THREAD_BUILDERS, ({ kind, reason }) => [
            {
              kind,
              organizationId: REINTERSECT_ORG_ID,
              context: {
                circleId: null,
                cardId: null,
                title: null,
                titleByMachine: true,
                agentKind: null,
              },
              subject: { kind: "story", id: story.id },
              occurrenceKey: `storyThread:${story.id}:${reason}:${AT}`,
              actorId: null,
              occurredAt: AT,
              watchingMemberIds: [],
              audience: [
                {
                  memberId: FABIA_MEMBER_ID,
                  reason,
                  tier: "worthKnowing",
                  verb: null,
                  target: null,
                  readAt: null,
                },
              ],
            },
          ]),
        );
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "records nothing once the story is archived",
    () =>
      Effect.gen(function* () {
        const story = yield* seedStory({ archivedAt: new Date(AT) });
        const steer = yield* seedSteer(story.id);
        const memberIds = [FABIA_MEMBER_ID];

        const mention = yield* storyMentionSignals({
          payload: { steerId: steer.id },
          context: NO_CONTEXT,
          memberIds,
        });
        const updated = yield* storyUpdatedYourTextSignals({
          payload: { storyId: story.id, revisionId: "revision-1", activityId: createUlid(AT) },
          context: NO_CONTEXT,
          memberIds,
        });
        const threads = yield* Effect.forEach(THREAD_BUILDERS, ({ build }) =>
          build({
            payload: { storyId: story.id, notifiedAt: AT },
            context: NO_CONTEXT,
            memberIds,
          }),
        );

        expect([mention, updated, ...threads]).toStrictEqual([[], [], [], [], []]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
