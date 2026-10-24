import type { DetectionAct } from "./types.ts";
import { describe, expect, it } from "@effect/vitest";
import {
  AUSTIN_MEMBER_ID,
  BRUNO_MEMBER_ID,
  BRUNO_RE_MEMBER_ID,
  FABIA_MEMBER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { MeilisearchTest } from "@reintersect/effect/test";
import { Array, Effect, Option, TestClock } from "effect";
import { circleScope } from "#circleChat/testFixtures";
import {
  callHit,
  detectTestLayer,
  seedChat,
  seedCircle,
  seedDecision,
  seedOutsider,
} from "./detectFixtures.ts";
import { loadDetectionAudience } from "./signalSources.ts";
import { gatherSignals } from "./signals.ts";
import { hoursAgo, PROACTIVE_NOW, seedProactive } from "./testFixtures.ts";

const NOW = PROACTIVE_NOW;

const minutesAgo = (minutes: number) => new Date(NOW - minutes * 60_000);

interface GatherFixture {
  readonly teamId: string;
  readonly visibility: "public" | "private";
  readonly postId: string;
  readonly anchorMessageId: string;
  readonly act: DetectionAct;
}

const gather = Effect.fn("test.signals.gather")(function* ({
  teamId,
  visibility,
  postId,
  anchorMessageId,
  act,
}: GatherFixture) {
  const scope = circleScope({ teamId, organizationId: REINTERSECT_ORG_ID, visibility });
  const audienceCircleIds = yield* loadDetectionAudience(scope);

  return yield* gatherSignals({
    scope,
    postId,
    anchorMessageId: Option.some(anchorMessageId),
    act,
    audienceCircleIds,
  });
});

const revisitIn = Effect.fn("test.signals.revisit")(function* (teamId: string) {
  const { postId, messageIds } = yield* seedChat({
    teamId,
    title: "Hiring plan",
    lines: [
      {
        authorId: AUSTIN_MEMBER_ID,
        text: "Should we hire a second designer after all?",
        at: minutesAgo(3),
      },
    ],
  });

  return { postId, anchorMessageId: Array.headNonEmpty(messageIds) };
});

describe("gatherSignals", () => {
  it.effect(
    "keeps a private circle's Decisions and calls inside that circle",
    () =>
      Effect.gen(function* () {
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const open = yield* seedCircle({ visibility: "public" });
        const closed = yield* seedCircle({
          visibility: "private",
          memberIds: [BRUNO_MEMBER_ID, AUSTIN_MEMBER_ID, FABIA_MEMBER_ID],
        });
        const leadership = yield* seedChat({
          teamId: closed,
          title: "Leadership hiring",
          lines: [{ authorId: BRUNO_MEMBER_ID, text: "One designer this year", at: hoursAgo(90) }],
        });
        const decisionId = yield* seedDecision({
          postId: leadership.postId,
          title: "One designer this year",
          summary: "We hire one designer this year and revisit in January.",
          at: hoursAgo(72),
          participantIds: [FABIA_MEMBER_ID],
        });
        const hits = [
          [{ id: decisionId, _rankingScore: 0.9 }],
          [],
          [callHit({ circleId: closed, speakerMemberId: FABIA_MEMBER_ID, score: 0.9 })],
        ];

        expect(
          yield* loadDetectionAudience(
            circleScope({ teamId: open, organizationId: REINTERSECT_ORG_ID }),
          ),
        ).not.toContain(closed);

        const publicAsk = yield* revisitIn(open);

        yield* meilisearch.setSearchResponses(hits);

        const outside = yield* gather({
          teamId: open,
          visibility: "public",
          ...publicAsk,
          act: "revisit",
        });

        expect(Option.map(outside, ({ scenes, leads }) => ({ scenes, leads }))).toEqual(
          Option.some({ scenes: [], leads: [] }),
        );
        expect(
          Array.some(yield* meilisearch.getSearchRequests, ({ filter }) =>
            String(filter).includes(closed),
          ),
        ).toBe(false);

        const privateAsk = yield* revisitIn(closed);
        const inside = yield* gather({
          teamId: closed,
          visibility: "private",
          ...privateAsk,
          act: "revisit",
        });

        expect(Option.map(inside, ({ scenes }) => Array.map(scenes, ({ _tag }) => _tag))).toEqual(
          Option.some(["reopens", "call_recall"]),
        );
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );

  it.effect(
    "routes an unanswered question past the asker, recent speakers, quiet, deactivated and outside people",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const meilisearch = yield* MeilisearchTest;

        yield* TestClock.setTime(NOW);

        const deactivated = yield* seedOutsider({ name: "Dee Activated", deactivated: true });
        const outsider = yield* seedOutsider({ name: "Nina Outside", deactivated: false });
        const teamId = yield* seedCircle({
          visibility: "private",
          memberIds: [
            BRUNO_MEMBER_ID,
            AUSTIN_MEMBER_ID,
            FABIA_MEMBER_ID,
            BRUNO_RE_MEMBER_ID,
            deactivated,
          ],
        });
        const { postId, messageIds } = yield* seedChat({
          teamId,
          title: "SSO doc",
          lines: [
            { authorId: AUSTIN_MEMBER_ID, text: "I looked at SSO yesterday", at: minutesAgo(90) },
            { authorId: BRUNO_MEMBER_ID, text: "Who owns the SSO doc?", at: minutesAgo(60) },
          ],
        });
        const question = Array.lastNonEmpty(messageIds);

        yield* db.conversationCard.update({
          where: { id: postId },
          data: {
            openQuestions: [{ messageId: question, askedBy: BRUNO_MEMBER_ID, addressedTo: [] }],
          },
        });
        yield* Effect.forEach([48, 72], (hours) =>
          seedProactive({
            at: hoursAgo(hours),
            teamId,
            mentionedMemberIds: [FABIA_MEMBER_ID],
            outcome: "ignored",
            scoredAt: hoursAgo(12),
          }),
        );
        yield* meilisearch.setSearchResponses([
          [],
          [],
          Array.map(
            [
              BRUNO_MEMBER_ID,
              AUSTIN_MEMBER_ID,
              FABIA_MEMBER_ID,
              deactivated,
              outsider,
              BRUNO_RE_MEMBER_ID,
            ],
            (speakerMemberId, seq) =>
              callHit({ circleId: teamId, speakerMemberId, score: 0.9 - seq * 0.05, seq }),
          ),
        ]);

        const signals = yield* gather({
          teamId,
          visibility: "private",
          postId,
          anchorMessageId: question,
          act: "unanswered",
        });

        expect(
          Option.map(signals, ({ leads }) => Array.map(leads, ({ memberId }) => memberId)),
        ).toEqual(Option.some([BRUNO_RE_MEMBER_ID]));
        expect(Option.map(signals, ({ scenes }) => Array.map(scenes, ({ _tag }) => _tag))).toEqual(
          Option.some(["who_knows", "call_recall"]),
        );

        yield* db.conversationCard.update({ where: { id: postId }, data: { openQuestions: [] } });

        expect(
          yield* gather({
            teamId,
            visibility: "private",
            postId,
            anchorMessageId: question,
            act: "unanswered",
          }),
        ).toEqual(Option.none());
      }).pipe(Effect.provide(detectTestLayer({}))),
    { timeout: 60_000 },
  );
});
