import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  createAllDbsLayer,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/zero/test";
import { Array, Effect, Option } from "effect";
import { EmitAppConversationEvents } from "./conversation";
import {
  appMention,
  lifecycleRows,
  paragraphDocument,
  rowsFor,
  seedCircle,
  seedConversation,
  seedEventInstall,
  textContent,
} from "./testFixtures";

const testLayer = createAllDbsLayer({ seed: true });

const CONVERSATION_SCOPES = ["conversations:read"];

const emit = (kind: "post" | "reply", id: string) =>
  EmitAppConversationEvents.run({ kind, id }, Option.none());

const seedReply = Effect.fn("test.appEvents.seedReply")(function* (
  postId: string,
  authorId: string,
  text: string,
) {
  const db = yield* PrismaService;

  const id = createId();

  yield* db.teamMessageBoardPostComment.create({
    data: { id, postId, authorId, content: paragraphDocument(textContent(text)) },
  });

  return id;
});

describe("app conversation events", () => {
  it.effect(
    "delivers posts and replies only to subscribed, scoped installs that see the circle",
    () =>
      Effect.gen(function* () {
        const publicCircle = yield* seedCircle({ visibility: "public" });
        const privateCircle = yield* seedCircle({ visibility: "private" });
        const subscribed = yield* seedEventInstall({
          events: ["post.created", "reply.created"],
          scopes: CONVERSATION_SCOPES,
        });
        const unscoped = yield* seedEventInstall({ events: ["post.created"], scopes: [] });
        const unsubscribed = yield* seedEventInstall({
          events: ["decision.published"],
          scopes: [...CONVERSATION_SCOPES, "decisions:read"],
        });
        const publicPost = yield* seedConversation({
          teamId: publicCircle,
          content: paragraphDocument(textContent("Ship it on Thursday")),
        });
        const privatePost = yield* seedConversation({
          teamId: privateCircle,
          content: paragraphDocument(textContent("Secret plans")),
        });
        const reply = yield* seedReply(publicPost, BRUNO_MEMBER_ID, "Load test passed");

        yield* emit("post", publicPost);
        yield* emit("post", privatePost);
        yield* emit("reply", reply);

        const rows = yield* rowsFor(subscribed);

        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({
          type: "post.created",
          payload: {
            post: {
              id: publicPost,
              title: "Launch plan",
              text: "Ship it on Thursday",
              circleId: publicCircle,
              circleName: `Circle ${publicCircle}`,
              author: { id: BRUNO_MEMBER_ID, kind: "member", memberId: BRUNO_MEMBER_ID },
              version: 1,
            },
          },
        });
        expect(rows[0]?.payload).toMatchObject({
          post: {
            url: expect.stringContaining(
              `/open/${REINTERSECT_ORG_ID}/circles/circle-${publicCircle}/conversation/${publicPost}`,
            ),
          },
        });
        expect(rows[1]).toMatchObject({
          type: "reply.created",
          payload: {
            reply: {
              id: reply,
              conversationId: publicPost,
              conversationTitle: "Launch plan",
              parentReplyId: null,
              text: "Load test passed",
            },
          },
        });
        expect(yield* rowsFor(unscoped)).toEqual([]);
        expect(yield* rowsFor(unsubscribed)).toEqual([]);
      }).pipe(Effect.provide(testLayer)),
  );

  it.effect("limits dev installs to circles their developer belongs to", () =>
    Effect.gen(function* () {
      const mine = yield* seedCircle({ visibility: "private" });
      const theirs = yield* seedCircle({ visibility: "public", memberIds: [FABIA_MEMBER_ID] });
      const dev = yield* seedEventInstall({
        events: ["post.created"],
        scopes: CONVERSATION_SCOPES,
        kind: "DevMember",
        memberId: BRUNO_MEMBER_ID,
      });
      const minePost = yield* seedConversation({
        teamId: mine,
        content: paragraphDocument(textContent("Mine")),
      });
      const theirPost = yield* seedConversation({
        teamId: theirs,
        content: paragraphDocument(textContent("Theirs")),
        authorId: FABIA_MEMBER_ID,
      });

      yield* emit("post", minePost);
      yield* emit("post", theirPost);

      const rows = yield* rowsFor(dev);

      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ type: "post.created", payload: { post: { id: minePost } } });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tells a mentioned app in any workspace circle and never echoes its own replies", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const privateCircle = yield* seedCircle({ visibility: "private" });
      const mentioned = yield* seedEventInstall({
        events: ["post.created", "reply.created", "app.mentioned"],
        scopes: CONVERSATION_SCOPES,
      });
      const bystander = yield* seedEventInstall({
        events: ["app.mentioned"],
        scopes: CONVERSATION_SCOPES,
      });
      const post = yield* seedConversation({
        teamId: privateCircle,
        content: paragraphDocument(appMention(mentioned), textContent(" what is on production?")),
      });
      const appActor = yield* db.actor.create({
        data: { kind: "app", appInstallId: mentioned, displayName: "Deploy board" },
      });
      const echo = yield* db.teamMessageBoardPostComment.create({
        data: {
          id: createId(),
          postId: post,
          authorId: appActor.id,
          content: paragraphDocument(appMention(mentioned), textContent(" web is live")),
        },
      });

      yield* emit("post", post);
      yield* emit("reply", echo.id);

      const rows = yield* rowsFor(mentioned);

      expect(rows.map(({ type }) => type).sort()).toEqual(["app.mentioned", "post.created"]);
      expect(rows.find(({ type }) => type === "app.mentioned")).toMatchObject({
        type: "app.mentioned",
        payload: {
          message: {
            id: post,
            conversationId: post,
            replyId: null,
            circleId: privateCircle,
            text: "@Deploy board what is on production?",
          },
        },
      });
      expect(yield* rowsFor(bystander)).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("delivers a private circle's later events once a member mentions the app there", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const privateCircle = yield* seedCircle({ visibility: "private" });
      const elsewhere = yield* seedCircle({ visibility: "private" });
      const install = yield* seedEventInstall({
        events: ["post.created", "app.mentioned"],
        scopes: CONVERSATION_SCOPES,
      });
      const otherApp = yield* seedEventInstall({ events: [], scopes: [] });
      const before = yield* seedConversation({
        teamId: privateCircle,
        content: paragraphDocument(textContent("Before anyone asked")),
      });
      const invitation = yield* seedConversation({
        teamId: privateCircle,
        content: paragraphDocument(appMention(install), textContent(" join us")),
      });
      const after = yield* seedConversation({
        teamId: privateCircle,
        content: paragraphDocument(textContent("Release notes")),
      });
      const otherActor = yield* db.actor.create({
        data: { kind: "app", appInstallId: otherApp, displayName: "Other app" },
      });
      const appMentioning = yield* seedConversation({
        teamId: elsewhere,
        content: paragraphDocument(appMention(install)),
        authorId: otherActor.id,
      });

      yield* emit("post", before);
      yield* emit("post", invitation);
      yield* emit("post", after);
      yield* emit("post", appMentioning);

      const delivered = Array.filterMap(yield* rowsFor(install), (row) =>
        row.type === "post.created" ? Option.some(row.payload) : Option.none(),
      );
      const invitations = yield* db.appEventSubscription.findMany({
        where: { installId: install },
        select: { type: true, teamId: true },
      });

      expect(delivered).toEqual([
        expect.objectContaining({ post: expect.objectContaining({ id: invitation }) }),
        expect.objectContaining({ post: expect.objectContaining({ id: after }) }),
      ]);
      expect(invitations).toEqual([{ type: "circle.invited", teamId: privateCircle }]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("tells apps about an unfiled chat message with its circle and no conversation", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      const circle = yield* seedCircle({ visibility: "public" });
      const install = yield* seedEventInstall({
        events: ["reply.created", "app.mentioned"],
        scopes: CONVERSATION_SCOPES,
      });
      const message = createId();

      yield* db.teamMessageBoardPostComment.create({
        data: {
          id: message,
          postId: null,
          teamId: circle,
          filing: "pending",
          authorId: BRUNO_MEMBER_ID,
          content: paragraphDocument(appMention(install), textContent(" is web up?")),
        },
      });

      yield* emit("reply", message);

      const rows = yield* rowsFor(install);
      const created = rows.find(({ type }) => type === "reply.created");

      expect(rows.map(({ type }) => type).sort()).toEqual(["app.mentioned", "reply.created"]);
      expect(created).toMatchObject({
        payload: {
          reply: {
            id: message,
            circleId: circle,
            conversationId: null,
            conversationTitle: null,
            parentReplyId: null,
            text: "@Deploy board is web up?",
          },
        },
      });
      expect(created?.payload).toMatchObject({
        reply: { url: expect.stringContaining(`/circles/circle-${circle}#`) },
      });
      expect(rows.find(({ type }) => type === "app.mentioned")).toMatchObject({
        payload: { message: { id: message, circleId: circle, conversationId: null } },
      });
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps Connect circles and missing messages out of the outbox", () =>
    Effect.gen(function* () {
      const connected = yield* seedCircle({ visibility: "public", external: true });
      const install = yield* seedEventInstall({
        events: ["post.created", "app.mentioned"],
        scopes: CONVERSATION_SCOPES,
      });
      const post = yield* seedConversation({
        teamId: connected,
        content: paragraphDocument(appMention(install)),
      });

      yield* emit("post", post);
      yield* emit("reply", "missing-reply");

      expect(yield* lifecycleRows).toEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );
});
