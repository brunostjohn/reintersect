import { describe, expect, it } from "@effect/vitest";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  FABIA_USER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { getChatMessagePermalink, getConversationPermalink } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { appUrl } from "@reintersect/effect/utils";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { Audience, ToolAudience } from "#ai/tools/audience";
import { AgentConversationContext } from "#ai/tools/conversationContext";
import { ReadAppLogLive } from "./readAppLogLive";
import {
  atMinute,
  moveAppThreadToChat,
  seedAppReply,
  seedAppStream,
  seedAppThread,
  seedChatCircle,
} from "./testFixtures";

const TEST_TIMEOUT = { timeout: 60_000 };

const BRUNO = { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID };

const FABIA = { memberId: FABIA_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: FABIA_USER_ID };

const seededDatabase = () => createAllDbsLayer({ seed: true });

const as =
  (subject: typeof BRUNO) =>
  <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.provideService(effect, CurrentUser, subject);

const eventIds = (events: ReadonlyArray<{ readonly id: string }>) =>
  Array.map(events, ({ id }) => id);

const seedAppLog = Effect.gen(function* () {
  const teamId = yield* seedChatCircle({ slug: "apps-chat" });
  const github = yield* seedAppStream({ teamId, name: "GitHub", minute: -2 });
  const linear = yield* seedAppStream({ teamId, name: "Linear", minute: -1 });
  const deployLogId = yield* seedAppThread({
    teamId,
    app: github,
    postId: "apps-deploy",
    title: "Deploy failed on main",
    text: "The deploy of 4f2c1 failed at the migrate step.",
    minute: 1,
  });
  const retryLogId = yield* seedAppReply({
    teamId,
    app: github,
    postId: "apps-deploy",
    commentId: "apps-deploy-retry",
    text: "Retry succeeded.",
    minute: 2,
  });
  const issueLogId = yield* seedAppThread({
    teamId,
    app: linear,
    postId: "apps-issue",
    title: "ENG-12 closed",
    text: "Fabia closed ENG-12, Pricing page copy.",
    minute: 3,
  });
  const deployEntryId = yield* moveAppThreadToChat({ teamId, postId: "apps-deploy", minute: 4 });

  return { teamId, github, linear, deployLogId, retryLogId, issueLogId, deployEntryId };
});

describe("ReadAppLog", () => {
  it.effect(
    "reads the Apps log newest first, pages back, filters by app and time, and flags moved threads",
    () =>
      Effect.gen(function* () {
        const log = yield* seedAppLog;

        const first = yield* ReadAppLogLive({ circleId: log.teamId, limit: 2 }).pipe(as(BRUNO));

        const second = yield* ReadAppLogLive({
          circleId: log.teamId,
          cursor: first.nextCursor,
          limit: 2,
        }).pipe(as(BRUNO));
        const githubOnly = yield* ReadAppLogLive({
          circleId: log.teamId,
          appStreamId: log.github.appStreamId,
        }).pipe(as(BRUNO));
        const recent = yield* ReadAppLogLive({ circleId: log.teamId, since: atMinute(2) }).pipe(
          as(BRUNO),
        );

        expect(eventIds(first.events)).toStrictEqual([log.issueLogId, log.retryLogId]);
        expect(first.nextCursor).toBe(log.retryLogId);
        expect(first.apps).toStrictEqual([
          { id: log.github.appStreamId, name: "GitHub" },
          { id: log.linear.appStreamId, name: "Linear" },
        ]);
        expect(first.events[0]).toStrictEqual({
          id: log.issueLogId,
          app: { id: log.linear.appStreamId, name: "Linear" },
          at: atMinute(3),
          title: "ENG-12 closed",
          summary: "Fabia closed ENG-12, Pricing page copy.",
          conversationId: "apps-issue",
          movedToChat: false,
          link: getConversationPermalink({
            origin: appUrl,
            teamSlug: "apps-chat",
            postId: "apps-issue",
          }),
        });
        expect(first.events[1]).toMatchObject({
          app: { id: log.github.appStreamId, name: "GitHub" },
          title: "Deploy failed on main",
          summary: "Retry succeeded.",
          conversationId: "apps-deploy",
          movedToChat: true,
          chatLink: getChatMessagePermalink({
            origin: appUrl,
            teamSlug: "apps-chat",
            messageId: log.deployEntryId,
          }),
        });
        expect(eventIds(second.events)).toStrictEqual([log.deployLogId]);
        expect(second.events[0]).toMatchObject({
          summary: "The deploy of 4f2c1 failed at the migrate step.",
          movedToChat: true,
        });
        expect(second.nextCursor).toBeUndefined();
        expect(eventIds(githubOnly.events)).toStrictEqual([log.retryLogId, log.deployLogId]);
        expect(eventIds(recent.events)).toStrictEqual([log.issueLogId, log.retryLogId]);
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );

  it.effect(
    "refuses a connected workspace's turn, a circle the caller is not in, and no circle at all",
    () =>
      Effect.gen(function* () {
        const log = yield* seedAppLog;
        const privateTeamId = yield* seedChatCircle({
          slug: "apps-private",
          memberIds: [BRUNO_MEMBER_ID],
        });

        const circleTurn =
          (connectedCircle: boolean) =>
          <A, E, R>(effect: Effect.Effect<A, E, R>) =>
            effect.pipe(
              Effect.provideService(
                ToolAudience,
                Audience.Circle({
                  circleId: log.teamId,
                  allowedCircleIds: [log.teamId],
                  sourcePostId: "source-post",
                  sourceReplyId: Option.none(),
                }),
              ),
              Effect.provideService(AgentConversationContext, {
                memory: { connectedCircle },
              } as never),
              as(BRUNO),
            );
        const tag = <A, E extends { readonly _tag: string }, R>(effect: Effect.Effect<A, E, R>) =>
          Effect.map(Effect.flip(effect), ({ _tag }) => _tag);

        const connected = yield* tag(ReadAppLogLive({}).pipe(circleTurn(true)));
        const answeringHere = yield* ReadAppLogLive({}).pipe(circleTurn(false));
        const outsider = yield* tag(ReadAppLogLive({ circleId: privateTeamId }).pipe(as(FABIA)));
        const noCircle = yield* tag(ReadAppLogLive({}).pipe(as(BRUNO)));

        expect(connected).toBe("CircleUnavailableError");
        expect(answeringHere.events).toHaveLength(3);
        expect(outsider).toBe("CircleUnavailableError");
        expect(noCircle).toBe("CircleReadInputError");
      }).pipe(Effect.provide(seededDatabase())),
    TEST_TIMEOUT,
  );
});
