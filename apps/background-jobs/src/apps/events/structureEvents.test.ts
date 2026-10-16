import type { AppConversationBaseline } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import { userDisplayName } from "@reintersect/effect/utils";
import { BRUNO_MEMBER_ID, createAllDbsLayer, FABIA_MEMBER_ID } from "@reintersect/zero/test";
import { Effect, Option } from "effect";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { EmitAppConversationAgreedEvents } from "./agreements";
import { EmitAppConversationUpdatedEvents } from "./conversationUpdates";
import { EmitAppMessageFiledEvents } from "./filing";
import {
  lifecycleRows,
  paragraphDocument,
  rowsFor,
  seedCircle,
  seedConversation,
  seedEventInstall,
  textContent,
} from "./testFixtures";

const testLayer = createAllDbsLayer({ seed: true });

const withFlagOn = Effect.locally(MemoryFeatureGateOverride, true);

const STRUCTURE_EVENTS = ["message.filed", "conversation.updated", "conversation.agreed"];

const CONVERSATION_SCOPES = ["conversations:read"];

const seedChatConversation = Effect.fn("test.appEvents.seedChatConversation")(function* (
  teamId: string,
  titleText: string,
) {
  const db = yield* PrismaService;

  const postId = yield* seedConversation({
    teamId,
    content: paragraphDocument(textContent(titleText)),
  });

  yield* db.conversationCard.create({ data: { id: postId, teamId, titleText } });

  return postId;
});

interface SeedChatMessageOptions {
  readonly teamId: string;
  readonly postId: string | null;
  readonly authorId?: string;
}

const seedChatMessage = Effect.fn("test.appEvents.seedChatMessage")(function* ({
  teamId,
  postId,
  authorId = BRUNO_MEMBER_ID,
}: SeedChatMessageOptions) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: {
      id,
      teamId,
      postId,
      filing: postId === null ? "pending" : "explicit",
      authorId,
      content: paragraphDocument(textContent("Pricing copy is ready")),
    },
  });

  return id;
});

const BASELINE: AppConversationBaseline = {
  title: "Pricing page",
  line: null,
  phase: "discussing",
  label: null,
  waitingOn: [],
};

describe("message.filed", () => {
  it.effect("sends one event per message that got, changed or lost its conversation", () =>
    Effect.gen(function* () {
      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: STRUCTURE_EVENTS,
        scopes: CONVERSATION_SCOPES,
      });
      const pricing = yield* seedChatConversation(circle, "Pricing page");
      const launch = yield* seedChatConversation(circle, "Launch checklist");
      const filed = yield* seedChatMessage({ teamId: circle, postId: null });
      const moved = yield* seedChatMessage({ teamId: circle, postId: null });
      const unfiled = yield* seedChatMessage({ teamId: circle, postId: null });
      const stayed = yield* seedChatMessage({ teamId: circle, postId: null });

      yield* EmitAppMessageFiledEvents.run(
        {
          teamId: circle,
          filing: "corrected",
          changes: [
            { messageId: filed, fromPostId: null, toPostId: pricing },
            { messageId: moved, fromPostId: pricing, toPostId: launch },
            { messageId: unfiled, fromPostId: launch, toPostId: null },
            { messageId: stayed, fromPostId: pricing, toPostId: pricing },
          ],
        },
        Option.none(),
      );

      const rows = yield* rowsFor(install);

      expect(rows).toHaveLength(3);
      expect(rows).toEqual(
        expect.arrayContaining([
          {
            installId: install,
            type: "message.filed",
            payload: {
              messageId: filed,
              circleId: circle,
              conversationId: pricing,
              previousConversationId: null,
              conversationTitle: "Pricing page",
              filing: "corrected",
            },
          },
          {
            installId: install,
            type: "message.filed",
            payload: {
              messageId: moved,
              circleId: circle,
              conversationId: launch,
              previousConversationId: pricing,
              conversationTitle: "Launch checklist",
              filing: "corrected",
            },
          },
          {
            installId: install,
            type: "message.filed",
            payload: {
              messageId: unfiled,
              circleId: circle,
              conversationId: null,
              previousConversationId: launch,
              conversationTitle: null,
              filing: "corrected",
            },
          },
        ]),
      );
    }).pipe(withFlagOn, Effect.provide(testLayer)),
  );

  it.effect(
    "skips installs without the subscription, the scope or reach, and the app's own messages",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const circle = yield* seedCircle({ visibility: "private" });
        const invited = yield* seedEventInstall({
          events: STRUCTURE_EVENTS,
          scopes: CONVERSATION_SCOPES,
        });
        const uninvited = yield* seedEventInstall({
          events: STRUCTURE_EVENTS,
          scopes: CONVERSATION_SCOPES,
        });
        const unscoped = yield* seedEventInstall({ events: STRUCTURE_EVENTS, scopes: [] });
        const unsubscribed = yield* seedEventInstall({
          events: ["reply.created"],
          scopes: CONVERSATION_SCOPES,
        });
        const otherDeveloper = yield* seedEventInstall({
          events: STRUCTURE_EVENTS,
          scopes: CONVERSATION_SCOPES,
          kind: "DevMember",
          memberId: FABIA_MEMBER_ID,
        });

        yield* db.appEventSubscription.createMany({
          data: [invited, unscoped, unsubscribed].map((installId) => ({
            installId,
            type: "circle.invited",
            teamId: circle,
          })),
        });

        const pricing = yield* seedChatConversation(circle, "Pricing page");
        const appActor = yield* db.actor.create({
          data: { kind: "app", appInstallId: invited, displayName: "Deploy board" },
        });
        const own = yield* seedChatMessage({ teamId: circle, postId: null, authorId: appActor.id });
        const person = yield* seedChatMessage({ teamId: circle, postId: null });

        yield* EmitAppMessageFiledEvents.run(
          {
            teamId: circle,
            filing: "machine",
            changes: [
              { messageId: own, fromPostId: null, toPostId: pricing },
              { messageId: person, fromPostId: null, toPostId: pricing },
            ],
          },
          Option.none(),
        );

        expect(yield* rowsFor(invited)).toMatchObject([
          { type: "message.filed", payload: { messageId: person, filing: "machine" } },
        ]);
        expect(yield* rowsFor(uninvited)).toEqual([]);
        expect(yield* rowsFor(unscoped)).toEqual([]);
        expect(yield* rowsFor(unsubscribed)).toEqual([]);
        expect(yield* rowsFor(otherDeveloper)).toEqual([]);
      }).pipe(withFlagOn, Effect.provide(testLayer)),
  );

  it.effect("stays quiet where the chat surface is off: posts circles and connected circles", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const posts = yield* seedCircle({ visibility: "public" });
      const connected = yield* seedCircle({ visibility: "public", external: true });

      yield* seedEventInstall({ events: STRUCTURE_EVENTS, scopes: CONVERSATION_SCOPES });
      yield* db.team.update({ where: { id: posts }, data: { kind: "posts" } });

      yield* Effect.forEach([posts, connected], (teamId) =>
        Effect.gen(function* () {
          const postId = yield* seedChatConversation(teamId, "Pricing page");
          const messageId = yield* seedChatMessage({ teamId, postId: null });

          yield* EmitAppMessageFiledEvents.run(
            {
              teamId,
              filing: "machine",
              changes: [{ messageId, fromPostId: null, toPostId: postId }],
            },
            Option.none(),
          );
        }),
      );

      expect(yield* lifecycleRows).toEqual([]);
    }).pipe(withFlagOn, Effect.provide(testLayer)),
  );
});

describe("conversation.updated", () => {
  it.effect("sends the latest card with the fields that changed since the baseline", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: STRUCTURE_EVENTS,
        scopes: CONVERSATION_SCOPES,
      });
      const postId = yield* seedChatConversation(circle, "Pricing page");

      yield* db.conversationCard.update({
        where: { id: postId },
        data: { phase: "waiting", whereStands: "Fabia is checking the copy", revision: 3 },
      });
      yield* db.conversationMember.create({
        data: { teamId: circle, postId, memberId: FABIA_MEMBER_ID, waitingOn: true },
      });

      const fabia = yield* db.member.findUniqueOrThrow({
        where: { id: FABIA_MEMBER_ID },
        select: { user: { select: { name: true, firstName: true, lastName: true } } },
      });

      yield* EmitAppConversationUpdatedEvents.run(
        { teamId: circle, postId, baseline: BASELINE },
        Option.none(),
      );

      expect(yield* rowsFor(install)).toEqual([
        {
          installId: install,
          type: "conversation.updated",
          payload: {
            conversationId: postId,
            circleId: circle,
            title: "Pricing page",
            line: "Fabia is checking the copy",
            status: { phase: "waiting", label: null },
            waitingOn: [{ memberId: FABIA_MEMBER_ID, name: userDisplayName(fabia.user) }],
            changed: ["line", "status", "waitingOn"],
            source: "machine",
            revision: 3,
          },
        },
      ]);
    }).pipe(withFlagOn, Effect.provide(testLayer)),
  );

  it.effect("skips a refresh nothing visible changed in and credits a person's status", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: STRUCTURE_EVENTS,
        scopes: CONVERSATION_SCOPES,
      });
      const postId = yield* seedChatConversation(circle, "Pricing page");

      yield* EmitAppConversationUpdatedEvents.run(
        { teamId: circle, postId, baseline: BASELINE },
        Option.none(),
      );

      expect(yield* rowsFor(install)).toEqual([]);

      yield* db.conversationCard.update({
        where: { id: postId },
        data: { phase: "done", phaseSource: "person", openQuestions: ["Who signs off?"] },
      });
      yield* EmitAppConversationUpdatedEvents.run(
        { teamId: circle, postId, baseline: BASELINE },
        Option.none(),
      );

      expect(yield* rowsFor(install)).toMatchObject([
        {
          type: "conversation.updated",
          payload: { status: { phase: "done" }, changed: ["status"], source: "person" },
        },
      ]);
    }).pipe(withFlagOn, Effect.provide(testLayer)),
  );
});

describe("conversation.agreed", () => {
  it.effect("tells subscribed installs what was agreed, by Reintersect or a person", () =>
    Effect.gen(function* () {
      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: ["conversation.agreed"],
        scopes: CONVERSATION_SCOPES,
      });
      const unsubscribed = yield* seedEventInstall({
        events: ["conversation.updated"],
        scopes: CONVERSATION_SCOPES,
      });
      const postId = yield* seedChatConversation(circle, "Pricing page");
      const proposal = yield* seedChatMessage({ teamId: circle, postId });

      yield* EmitAppConversationAgreedEvents.run(
        {
          teamId: circle,
          postId,
          statement: "Ship the pricing page on Thursday",
          sourceMessageIds: [proposal],
          source: "machine",
          revision: 2,
        },
        Option.none(),
      );
      yield* EmitAppConversationAgreedEvents.run(
        {
          teamId: circle,
          postId,
          statement: "Ship the pricing page on Thursday",
          sourceMessageIds: [proposal],
          source: "person",
          revision: 2,
        },
        Option.none(),
      );

      const rows = yield* rowsFor(install);

      expect(rows).toHaveLength(2);
      expect(rows).toEqual(
        expect.arrayContaining(
          ["machine", "person"].map((source) => ({
            installId: install,
            type: "conversation.agreed",
            payload: {
              conversationId: postId,
              circleId: circle,
              statement: "Ship the pricing page on Thursday",
              sourceMessageIds: [proposal],
              source,
              revision: 2,
            },
          })),
        ),
      );
      expect(yield* rowsFor(unsubscribed)).toEqual([]);
    }).pipe(withFlagOn, Effect.provide(testLayer)),
  );
});
