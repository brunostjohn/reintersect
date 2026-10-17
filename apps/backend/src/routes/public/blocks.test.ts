import type { AppInstallTokenSubject } from "@reintersect/effect/services";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ReintersectApiInvalidRequestError } from "@reintersect/api";
import {
  ReintersectAppBlocksApi,
  ReintersectAppNotificationsApi,
  ReintersectAppRepliesApi,
} from "@reintersect/api/apps";
import {
  ALL_HANDS_DISCUSSION_POST_ID,
  ALL_HANDS_TEAM_ID,
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import { postCounts, postCountsSelect } from "@reintersect/database/turnState";
import { AppTokenIssuer, recordAppCircleInvitations } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Layer, Ref } from "effect";
import {
  BLOCK_TYPE,
  BlocksTestLayer,
  blocksManifest,
  FakeApp,
  seedBlocksApp,
} from "#apps/blocks/testFixtures";
import { AppTokenIssuerTestLayer } from "#apps/install/testFixtures";
import {
  ReintersectAppBlockMiddlewareLive,
  ReintersectAppInstallMiddlewareLive,
} from "#public/auth/appPrincipal";
import { loadReplyPage, toReplyPage } from "#public/replies";
import { ReintersectAppRepliesApiLive } from "./appReplies";
import { ReintersectAppBlocksApiLive } from "./blocks";
import { ReintersectAppNotificationsApiLive } from "./notifications";

const BlocksTestApi = HttpApi.make("ReintersectAppApi")
  .add(ReintersectAppBlocksApi)
  .add(ReintersectAppNotificationsApi)
  .add(ReintersectAppRepliesApi)
  .addError(ReintersectApiInvalidRequestError);

const BlocksRoutes = HttpLayerRouter.addHttpApi(BlocksTestApi).pipe(
  Layer.provide(
    Layer.mergeAll(
      ReintersectAppBlocksApiLive,
      ReintersectAppNotificationsApiLive,
      ReintersectAppRepliesApiLive,
    ),
  ),
  Layer.provide(
    Layer.mergeAll(ReintersectAppInstallMiddlewareLive, ReintersectAppBlockMiddlewareLive).pipe(
      Layer.provide(AppTokenIssuerTestLayer),
    ),
  ),
  Layer.provide(HttpServer.layerContext),
);

type RouteServices = Exclude<Layer.Layer.Context<typeof BlocksRoutes>, HttpLayerRouter.HttpRouter>;

const ORIGIN = "http://backend.test";

const makeHandler = Effect.gen(function* () {
  const services = yield* Effect.context<RouteServices>();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    BlocksRoutes.pipe(Layer.provide(Layer.succeedContext(services))),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (method: string, path: string, token: string, body?: unknown) =>
    Effect.promise(async () => {
      const response = await handler(
        new Request(`${ORIGIN}${path}`, {
          method,
          headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
          body: body === undefined ? undefined : JSON.stringify(body),
        }),
      );
      const text = await response.text();

      return { status: response.status, body: text.length === 0 ? null : JSON.parse(text) };
    });
});

const seedApp = (manifest?: Parameters<typeof seedBlocksApp>[0]) =>
  Effect.gen(function* () {
    const seeded = yield* seedBlocksApp(manifest);

    yield* recordAppCircleInvitations([
      { installId: seeded.installId, circleId: ALL_HANDS_TEAM_ID },
    ]);

    const scopes = manifest?.scopes ?? blocksManifest().scopes;
    const subject = {
      installId: seeded.installId,
      appId: seeded.appId,
      workspaceId: REINTERSECT_ORG_ID,
      scopes,
    };
    const { token } = yield* Effect.flatMap(AppTokenIssuer, (issuer) =>
      issuer.issueInstallToken(subject),
    ).pipe(Effect.provide(AppTokenIssuerTestLayer));

    return { ...seeded, subject, token };
  });

const interactionToken = (subject: AppInstallTokenSubject, blockId: string) =>
  Effect.flatMap(AppTokenIssuer, (issuer) =>
    issuer.issueInteractionToken({ ...subject, blockId, invocationId: "inv_test" }),
  ).pipe(
    Effect.map(({ token }) => token),
    Effect.provide(AppTokenIssuerTestLayer),
  );

const insertBody = { type: BLOCK_TYPE, props: { question: "Ship it?" } };

describe("app blocks API", () => {
  it.scopedLive("inserts a block as a reply authored by the app and reads it back", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const fake = yield* FakeApp;
      const posthog = yield* PosthogTest;

      const send = yield* makeHandler;
      const { installId, appId, token } = yield* seedApp();
      const before = postCounts(
        yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          select: postCountsSelect,
        }),
      );

      const inserted = yield* send("POST", "/v0/blocks", token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      const read = yield* send("GET", `/v0/blocks/${inserted.body.id}`, token);
      const reply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
        where: { id: inserted.body.replyId },
        select: {
          content: true,
          repliesToId: true,
          triggeredByMemberId: true,
          author: { select: { kind: true, appInstallId: true } },
          event: { select: { kind: true, parentId: true } },
        },
      });
      const after = postCounts(
        yield* db.teamMessageBoardPost.findUniqueOrThrow({
          where: { id: ALL_HANDS_DISCUSSION_POST_ID },
          select: postCountsSelect,
        }),
      );
      const calls = yield* Ref.get(fake.calls);
      const listed = yield* loadReplyPage({
        limit: 1000,
        parent: { postId: ALL_HANDS_DISCUSSION_POST_ID, repliesToId: null },
      }).pipe(Effect.flatMap((rows) => toReplyPage(rows, 1000)));

      expect(listed.items.find(({ id }) => id === inserted.body.replyId)?.author).toEqual({
        id: expect.any(String),
        kind: "app",
        displayName: "Acme Deploys",
        avatarUrl: null,
        appStream: null,
      });
      expect(inserted).toMatchObject({
        status: 200,
        body: {
          appId,
          type: BLOCK_TYPE,
          props: { question: "Ship it?" },
          state: { status: "open" },
          version: 0,
          final: false,
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        },
      });
      expect(read).toStrictEqual({ status: 200, body: inserted.body });
      expect(reply).toMatchObject({
        repliesToId: null,
        triggeredByMemberId: null,
        author: { kind: "app", appInstallId: installId },
        event: { kind: "reply", parentId: null },
        content: {
          type: "doc",
          content: [
            {
              type: "integrationBlock",
              attrs: { blockId: inserted.body.id, appId, blockType: BLOCK_TYPE },
            },
          ],
        },
      });
      expect(after.commentCount).toBe(before.commentCount + 1);
      expect(calls).toContainEqual({
        type: "block.insert",
        installId,
        actorMemberId: undefined,
        data: {
          type: BLOCK_TYPE,
          props: { question: "Ship it?" },
          target: { conversationId: ALL_HANDS_DISCUSSION_POST_ID, circleId: ALL_HANDS_TEAM_ID },
        },
      });
      expect(
        (yield* posthog.getCapturedEvents).filter(
          ({ event }) => event === "integration_block_inserted",
        ),
      ).toEqual([
        expect.objectContaining({
          distinctId: BRUNO_USER_ID,
          properties: expect.objectContaining({
            app_id: appId,
            block_id: inserted.body.id,
            block_type: BLOCK_TYPE,
            install_kind: "workspace",
            source: "api",
            host: "reply",
          }),
        }),
      ]);
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive("still inserts the block when analytics capture fails", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;
      const posthog = yield* PosthogTest;

      const send = yield* makeHandler;
      const { token } = yield* seedApp();

      yield* posthog.failCaptures;

      const inserted = yield* send("POST", "/v0/blocks", token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });

      expect(inserted.status).toBe(200);
      expect(
        yield* db.integrationBlock.count({
          where: {
            id: inserted.body.id,
            postId: ALL_HANDS_DISCUSSION_POST_ID,
            insertSource: "Api",
          },
        }),
      ).toBe(1);
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive(
    "places subreplies one level deep in a posts circle and rejects foreign targets",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const send = yield* makeHandler;
        const { token } = yield* seedApp();

        yield* db.team.update({ where: { id: ALL_HANDS_TEAM_ID }, data: { kind: "posts" } });

        const top = yield* send("POST", "/v0/blocks", token, {
          ...insertBody,
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const nested = yield* send("POST", "/v0/blocks", token, {
          ...insertBody,
          replyTo: top.body.replyId,
        });
        const tooDeep = yield* send("POST", "/v0/blocks", token, {
          ...insertBody,
          replyTo: nested.body.replyId,
        });
        const missing = yield* send("POST", "/v0/blocks", token, {
          ...insertBody,
          conversationId: "conversation-that-does-not-exist",
        });
        const unknownType = yield* send("POST", "/v0/blocks", token, {
          type: "not-declared",
          props: {},
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const invalidProps = yield* send("POST", "/v0/blocks", token, {
          type: BLOCK_TYPE,
          props: { question: "" },
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        });
        const subreply = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
          where: { id: nested.body.replyId },
          select: { repliesToId: true, event: { select: { parentId: true } } },
        });

        expect(nested.status).toBe(200);
        expect(subreply.repliesToId).toBe(top.body.replyId);
        expect(subreply.event?.parentId).not.toBeNull();
        expect(tooDeep).toMatchObject({
          status: 422,
          body: {
            _tag: "ReintersectApiReplyNestingLimitError",
            parentReplyId: nested.body.replyId,
          },
        });
        expect(missing).toMatchObject({
          status: 404,
          body: { _tag: "ReintersectApiConversationNotFoundError" },
        });
        expect(unknownType).toMatchObject({
          status: 422,
          body: { _tag: "ReintersectAppBlockTypeUnknownError", blockType: "not-declared" },
        });
        expect(invalidProps).toMatchObject({
          status: 422,
          body: { _tag: "ReintersectAppBlockPropsInvalidError" },
        });
      }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive("merges and replaces state with optimistic versions", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const { token } = yield* seedApp();

      const inserted = yield* send("POST", "/v0/blocks", token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      const path = `/v0/blocks/${inserted.body.id}`;

      const merged = yield* send("PATCH", path, token, {
        state: { note: "shipping" },
        expectedVersion: 0,
      });
      const stale = yield* send("PATCH", path, token, {
        state: { note: "late" },
        expectedVersion: 0,
      });
      const replaced = yield* send("PUT", `${path}/state`, token, { state: { status: "done" } });
      const revalidated = yield* send("POST", `${path}/revalidate`, token);
      const missing = yield* send("GET", "/v0/blocks/block-that-does-not-exist", token);

      expect(merged).toMatchObject({
        status: 200,
        body: { version: 1, state: { status: "open", note: "shipping" } },
      });
      expect(stale).toMatchObject({
        status: 409,
        body: {
          _tag: "ReintersectAppBlockVersionConflictError",
          expectedVersion: 0,
          currentVersion: 1,
        },
      });
      expect(replaced).toMatchObject({
        status: 200,
        body: { version: 2, state: { status: "done" } },
      });
      expect(revalidated.status).toBe(202);
      expect(missing).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppBlockNotFoundError" },
      });
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive("finds blocks by state and updates them in bulk", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const { token } = yield* seedApp();

      yield* send("POST", "/v0/blocks", token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      yield* send("POST", "/v0/blocks", token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });

      const firstPage = yield* send("POST", "/v0/blocks/query", token, {
        type: BLOCK_TYPE,
        stateMatch: { status: "open" },
        limit: 1,
      });
      const secondPage = yield* send("POST", "/v0/blocks/query", token, {
        type: BLOCK_TYPE,
        stateMatch: { status: "open" },
        cursor: firstPage.body.nextCursor,
      });
      const badCursor = yield* send("POST", "/v0/blocks/query", token, {
        type: BLOCK_TYPE,
        stateMatch: {},
        cursor: "block-from-elsewhere",
      });
      const updated = yield* send("PATCH", "/v0/blocks", token, {
        type: BLOCK_TYPE,
        stateMatch: { status: "open" },
        state: { status: "closed" },
      });
      const closed = yield* send("POST", "/v0/blocks/query", token, {
        type: BLOCK_TYPE,
        stateMatch: { status: "closed" },
      });

      expect(firstPage.body.items).toHaveLength(1);
      expect(firstPage.body.nextCursor).toBe(firstPage.body.items[0].id);
      expect(secondPage.body).toMatchObject({
        items: [{ state: { status: "open" } }],
        nextCursor: null,
      });
      expect(badCursor).toMatchObject({
        status: 400,
        body: { _tag: "ReintersectApiInvalidCursorError", cursor: "block-from-elsewhere" },
      });
      expect(updated).toStrictEqual({ status: 200, body: { updatedCount: 2 } });
      expect(closed.body.items).toHaveLength(2);
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive("requires blocks:write for writes and scopes interaction tokens to one block", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const writer = yield* seedApp();
      const reader = yield* seedApp(blocksManifest({ scopes: ["notifications:write"] }));

      const first = yield* send("POST", "/v0/blocks", writer.token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      const second = yield* send("POST", "/v0/blocks", writer.token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      const interaction = yield* interactionToken(writer.subject, first.body.id);

      const unscoped = yield* send("POST", "/v0/blocks", reader.token, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });
      const foreignInstall = yield* send("GET", `/v0/blocks/${first.body.id}`, reader.token);
      const ownBlock = yield* send("GET", `/v0/blocks/${first.body.id}`, interaction);
      const otherBlock = yield* send("GET", `/v0/blocks/${second.body.id}`, interaction);
      const interactionUpdate = yield* send("PATCH", `/v0/blocks/${first.body.id}`, interaction, {
        state: { note: "deferred" },
      });
      const interactionInsert = yield* send("POST", "/v0/blocks", interaction, {
        ...insertBody,
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
      });

      expect(unscoped).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppScopeMissingError", scope: "blocks:write" },
      });
      expect(foreignInstall.status).toBe(404);
      expect(ownBlock).toMatchObject({ status: 200, body: { id: first.body.id } });
      expect(otherBlock).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectAppBlockNotFoundError" },
      });
      expect(interactionUpdate).toMatchObject({
        status: 200,
        body: { state: { note: "deferred" } },
      });
      expect(interactionInsert).toMatchObject({
        status: 401,
        body: { _tag: "ReintersectAppTokenInvalidError" },
      });
    }).pipe(Effect.provide(BlocksTestLayer)),
  );
});

describe("app notifications API", () => {
  it.scopedLive("accepts a notification for a workspace member and rejects the rest", () =>
    Effect.gen(function* () {
      const fake = yield* FakeApp;

      const send = yield* makeHandler;
      const seeded = yield* seedApp();
      const unscoped = yield* seedApp(blocksManifest({ scopes: ["blocks:write"] }));

      const accepted = yield* send("POST", "/v0/notifications", seeded.token, {
        memberId: BRUNO_MEMBER_ID,
        text: "Your deploy finished.",
        link: "https://deploys.example.com/acme/dpl_1",
      });
      const stranger = yield* send("POST", "/v0/notifications", seeded.token, {
        memberId: "member-from-another-workspace",
        text: "Hello",
      });
      const missingScope = yield* send("POST", "/v0/notifications", unscoped.token, {
        memberId: BRUNO_MEMBER_ID,
        text: "Hello",
      });

      expect(accepted.status).toBe(202);
      expect(yield* Ref.get(fake.notifications)).toEqual([
        {
          appId: seeded.appId,
          installId: seeded.installId,
          memberId: BRUNO_MEMBER_ID,
          text: "Your deploy finished.",
          link: "https://deploys.example.com/acme/dpl_1",
        },
      ]);
      expect(stranger).toMatchObject({
        status: 404,
        body: {
          _tag: "ReintersectAppMemberNotFoundError",
          memberId: "member-from-another-workspace",
        },
      });
      expect(missingScope).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppScopeMissingError", scope: "notifications:write" },
      });
    }).pipe(Effect.provide(BlocksTestLayer)),
  );
});

const replyManifest = () =>
  blocksManifest({ scopes: ["blocks:write", "notifications:write", "replies:write"] });

const paragraph = (content: ReadonlyArray<Record<string, unknown>>) => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

describe("app replies API", () => {
  it.scopedLive("posts replies and subreplies authored by the app", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const { token } = yield* seedApp(replyManifest());

      const top = yield* send("POST", "/v0/replies", token, {
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        content: paragraph([
          { type: "text", text: "Deployed for " },
          { type: "mention", attrs: { itemType: "person", id: BRUNO_MEMBER_ID } },
          { type: "text", text: " in " },
          {
            type: "mention",
            attrs: { itemType: "conversation", id: ALL_HANDS_DISCUSSION_POST_ID },
          },
        ]),
      });
      const nested = yield* send("POST", "/v0/replies", token, {
        replyTo: top.body.id,
        content: paragraph([{ type: "text", text: "Rolled back." }]),
      });

      expect(top).toMatchObject({
        status: 200,
        body: {
          conversationId: ALL_HANDS_DISCUSSION_POST_ID,
          parentReplyId: null,
          author: { kind: "app", displayName: "Acme Deploys", appStream: null },
        },
      });
      expect(top.body.content.content[0].content[1]).toMatchObject({
        type: "mention",
        attrs: { id: BRUNO_MEMBER_ID, itemType: "person" },
      });
      expect(nested).toMatchObject({
        status: 200,
        body: { parentReplyId: top.body.id, author: { kind: "app" } },
      });
    }).pipe(Effect.provide(BlocksTestLayer)),
  );

  it.scopedLive("requires replies:write and rejects assets from apps", () =>
    Effect.gen(function* () {
      const send = yield* makeHandler;
      const writer = yield* seedApp(replyManifest());
      const unscoped = yield* seedApp();

      const missingScope = yield* send("POST", "/v0/replies", unscoped.token, {
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        content: paragraph([{ type: "text", text: "Hello" }]),
      });
      const withImage = yield* send("POST", "/v0/replies", writer.token, {
        conversationId: ALL_HANDS_DISCUSSION_POST_ID,
        content: {
          type: "doc",
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Chart" }] },
            { type: "image", attrs: { id: "upload-1" } },
          ],
        },
      });
      const missingConversation = yield* send("POST", "/v0/replies", writer.token, {
        conversationId: "conversation-that-does-not-exist",
        content: paragraph([{ type: "text", text: "Hello" }]),
      });

      expect(missingScope).toMatchObject({
        status: 403,
        body: { _tag: "ReintersectAppScopeMissingError", scope: "replies:write" },
      });
      expect(withImage).toMatchObject({
        status: 422,
        body: {
          _tag: "ReintersectApiInvalidDocumentError",
          reason: "unsupported",
          path: ["content", "content", 1],
        },
      });
      expect(missingConversation).toMatchObject({
        status: 404,
        body: { _tag: "ReintersectApiConversationNotFoundError" },
      });
    }).pipe(Effect.provide(BlocksTestLayer)),
  );
});
