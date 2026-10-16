import type { AnalyticsService, Mux, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer, HttpServerRequest } from "@effect/platform";
import { afterEach, beforeEach, describe, expect, it, vi } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { RateLimitError } from "@reintersect/effect/errors";
import { LADDER_REVISION } from "@reintersect/effect/imageVariants";
import { deriveViewAssetKey, viewAssetPath } from "@reintersect/effect/utils";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Context, Duration, Effect, Exit, Layer } from "effect";
import { createFileUpload, createServerTestLayer } from "#__test__/index";
import { ConnectViewApi } from "#api";
import { CorsMiddleware } from "#cors";
import { rotateLink } from "./link";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";
import { ConnectViewApiLive } from "./viewApi";
import {
  CONNECT_VIEW_ASSET_RATE_LIMIT,
  CONNECT_VIEW_ASSET_VIEWER_RATE_LIMIT,
  openViewAssetGate,
} from "./viewAsset";
import { seedChatConversation, seedChatMessage } from "./viewChatFixtures";
import {
  locateBlockImage,
  seedViewBlock,
  seedViewBlockApp,
  viewBlockNode,
  viewBlockTree,
} from "./viewIntegrationBlockFixtures";
import {
  minutesAfterBase,
  seedConnection,
  seedPost,
  seedReintersectOnlyConnection,
  seedReply,
} from "./viewTestFixtures";

const DASHBOARD_ORIGIN = "http://localhost:5173";

const BUSY_READER = "203.0.113.7";

const OTHER_READER = "198.51.100.23";

const THIRD_READER = "192.0.2.41";

const TOO_MANY_REQUESTS = new RateLimitError({ message: "Too many requests, try again shortly" });

const ViewTestApi = HttpApi.make("Api").add(ConnectViewApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

beforeEach(() => vi.stubEnv("STACK_DASHBOARD_URL", DASHBOARD_ORIGIN));
afterEach(() => vi.unstubAllEnvs());

const makeViewClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | Mux | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ViewTestApi).pipe(
      Layer.provide(ConnectViewApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            services as Context.Context<Layer.Layer.Context<typeof ConnectViewApiLive>>,
          ),
          HttpServer.layerContext,
        ),
      ),
      Layer.provide(CorsMiddleware),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return (path: string, init: RequestInit = {}) =>
    Effect.promise(() =>
      handler(
        new Request(`http://localhost${path}`, { redirect: "manual", ...init }),
        Context.empty(),
      ),
    );
});

interface AssetPathOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly fileId: string;
  readonly search?: string;
}

const assetPath = ({ search = "", ...options }: AssetPathOptions) =>
  `${viewAssetPath(options)}${search}`;

const fileNode = (id: string) => ({ type: "file", attrs: { id, title: "brief.pdf" } });

const imageNode = (id: string) => ({ type: "image", attrs: { id, src: id } });

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

interface SeedFileOnPostOptions {
  readonly teamId: string;
  readonly overrides?: Parameters<typeof createFileUpload>[0];
}

const seedFileOnPost = Effect.fn("test.seedFileOnPost")(function* ({
  teamId,
  overrides = {},
}: SeedFileOnPostOptions) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({ fileName: "brief.pdf", ...overrides });
  const post = yield* seedPost({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Brief",
    createdAt: minutesAfterBase(0),
    content: documentOf(
      file.mimeType.startsWith("image/") ? imageNode(file.id) : fileNode(file.id),
    ),
  });

  yield* db.fileUpload.update({
    where: { id: file.id },
    data: { uploadLocation: "Post", locationId: post.id },
  });

  return { file, post };
});

interface SeedFileOnMessageOptions {
  readonly teamId: string;
  readonly minute: number;
  readonly postId?: string;
  readonly internal?: boolean;
  readonly inStream?: boolean;
}

const seedFileOnMessage = Effect.fn("test.seedFileOnMessage")(function* ({
  teamId,
  minute,
  ...message
}: SeedFileOnMessageOptions) {
  const db = yield* PrismaService;

  const file = yield* createFileUpload({ fileName: "brief.pdf" });
  const { id } = yield* seedChatMessage({
    teamId,
    authorId: BRUNO_MEMBER_ID,
    createdAt: minutesAfterBase(minute),
    text: "",
    content: documentOf(fileNode(file.id)),
    ...message,
  });

  yield* db.fileUpload.update({
    where: { id: file.id },
    data: { uploadLocation: "Comment", locationId: id },
  });

  return file;
});

const seedPostFile = Effect.fn("test.seedPostFile")(function* (
  overrides: Parameters<typeof createFileUpload>[0] = {},
) {
  const link = yield* seedConnection;

  const posted = yield* seedFileOnPost({ teamId: link.teamId, overrides });

  return { ...link, ...posted };
});

describe("connect keyed asset route", () => {
  it.scoped(
    "redirects to the inline file and the download for a referenced file",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, file } = yield* seedPostFile();
      const inline = yield* get(assetPath({ connectionId, linkNonce, fileId: file.id }));
      const download = yield* get(
        assetPath({ connectionId, linkNonce, fileId: file.id, search: "?download=1" }),
      );

      expect(inline.status).toBe(302);
      expect(inline.headers.get("location")).toBe(
        `https://aphrodite.cdn.reintersect.com/${file.objectUrl}`,
      );
      expect(inline.headers.get("cache-control")).toMatch(/^private, max-age=\d{6,}$/);
      expect(inline.headers.get("vary")).toBe("Origin");
      expect(download.status).toBe(302);
      expect(download.headers.get("location")).toBe(
        `https://aphrodite.cdn.reintersect.com/${file.objectUrl}`,
      );
      expect(download.headers.get("cache-control")).toBe("private, max-age=3600");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves image variants from the keyed route",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, file } = yield* seedPostFile({
        fileName: "photo.png",
        mimeType: "image/png",
        width: 2000,
        transformStatus: "Completed",
        transformRevision: LADDER_REVISION,
      });
      const response = yield* get(
        assetPath({ connectionId, linkNonce, fileId: file.id, search: "?w=320&f=webp" }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(
        `https://aphrodite.cdn.reintersect.com/${REINTERSECT_ORG_ID}/variants/${file.id}/w320.webp`,
      );
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "answers CORS for credential-less reads from the dashboard origin",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, file } = yield* seedPostFile();
      const headers = { origin: DASHBOARD_ORIGIN };
      const inline = yield* get(assetPath({ connectionId, linkNonce, fileId: file.id }), {
        headers,
      });
      const head = yield* get(assetPath({ connectionId, linkNonce, fileId: file.id }), {
        method: "HEAD",
        headers,
      });
      const download = yield* get(
        assetPath({ connectionId, linkNonce, fileId: file.id, search: "?download=1" }),
        { headers },
      );

      for (const response of [inline, head, download]) {
        expect(response.status).toBe(302);
        expect(response.headers.get("access-control-allow-origin")).toBe(DASHBOARD_ORIGIN);
        expect(response.headers.get("vary")).toContain("Origin");
      }
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "rejects a wrong key and a key from before the link was rotated",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, file } = yield* seedPostFile();
      const wrongKey = deriveViewAssetKey({ nonce: linkNonce, fileId: "other-file" });
      const wrong = yield* get(`/connect/asset/${connectionId}/${wrongKey}/${file.id}`);
      const before = assetPath({ connectionId, linkNonce, fileId: file.id });

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      const rotated = yield* get(before);

      expect(wrong.status).toBe(404);
      expect(rotated.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "hides files no visible post references",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, post } = yield* seedPostFile();
      const unreferenced = yield* createFileUpload({ fileName: "draft.pdf" });
      const internalFile = yield* createFileUpload({ fileName: "internal.pdf" });
      const internal = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Only for us",
        internal: true,
        content: documentOf(fileNode(internalFile.id)),
      });
      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privateFile = yield* createFileUpload({ fileName: "private.pdf" });
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Acquisition shortlist",
        createdAt: minutesAfterBase(2),
        content: documentOf(fileNode(privateFile.id)),
      });

      yield* db.fileUpload.update({
        where: { id: privateFile.id },
        data: { uploadLocation: "Post", locationId: privatePost.id },
      });
      yield* db.fileUpload.update({
        where: { id: unreferenced.id },
        data: { uploadLocation: "Post", locationId: post.id },
      });
      yield* db.fileUpload.update({
        where: { id: internalFile.id },
        data: { uploadLocation: "Comment", locationId: internal.id },
      });

      const notReferenced = yield* get(
        assetPath({ connectionId, linkNonce, fileId: unreferenced.id }),
      );
      const internalReply = yield* get(
        assetPath({ connectionId, linkNonce, fileId: internalFile.id }),
      );
      const otherCircle = yield* get(
        assetPath({ connectionId, linkNonce, fileId: privateFile.id }),
      );

      expect(notReferenced.status).toBe(404);
      expect(internalReply.status).toBe(404);
      expect(otherCircle.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves an image a shared integration block shows and hides one it does not",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { connectionId, linkNonce, teamId } = yield* seedConnection;
      const app = yield* seedViewBlockApp(teamId);
      const blockId = createId();
      const shown = yield* createFileUpload({ fileName: "chart.png", mimeType: "image/png" });
      const hidden = yield* createFileUpload({ fileName: "slot.png", mimeType: "image/png" });
      const post = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "Ship web",
        createdAt: minutesAfterBase(1),
        content: documentOf(viewBlockNode(app, blockId)),
      });

      yield* seedViewBlock({
        app,
        id: blockId,
        teamId,
        postId: post.id,
        tree: viewBlockTree(shown.id),
      });
      yield* locateBlockImage({ fileId: shown.id, blockId });
      yield* locateBlockImage({ fileId: hidden.id, blockId });

      const image = yield* get(assetPath({ connectionId, linkNonce, fileId: shown.id }));
      const refused = yield* get(assetPath({ connectionId, linkNonce, fileId: hidden.id }));

      expect(image.status).toBe(302);
      expect(image.headers.get("location")).toBe(
        `https://aphrodite.cdn.reintersect.com/${shown.objectUrl}`,
      );
      expect(refused.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves a disconnected Slack peer's link and refuses a connection without a Slack peer",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const get = yield* makeViewClient;

      const slack = yield* seedPostFile();
      const reintersectOnly = yield* seedReintersectOnlyConnection;
      const { file } = yield* seedFileOnPost({ teamId: reintersectOnly.teamId });

      yield* db.teamConnectionPeer.update({
        where: { id: slack.slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(5) },
      });

      const disconnected = yield* get(
        assetPath({
          connectionId: slack.connectionId,
          linkNonce: slack.linkNonce,
          fileId: slack.file.id,
        }),
      );
      const refused = yield* get(
        assetPath({
          connectionId: reintersectOnly.connectionId,
          linkNonce: reintersectOnly.linkNonce,
          fileId: file.id,
        }),
      );

      expect(disconnected.status).toBe(302);
      expect(refused.status).toBe(404);
      expect(yield* Effect.promise(() => refused.json())).toStrictEqual({
        _tag: "ConnectLinkInvalidError",
      });
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "stops serving files posted after the Slack channel left",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const get = yield* makeViewClient;

      const slack = yield* seedPostFile();

      yield* db.teamConnectionPeer.update({
        where: { id: slack.slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(5) },
      });

      const late = yield* createFileUpload({ fileName: "late.pdf" });
      const latePost = yield* seedPost({
        teamId: slack.teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "After the channel left",
        createdAt: minutesAfterBase(6),
        content: documentOf(fileNode(late.id)),
      });

      yield* db.fileUpload.update({
        where: { id: late.id },
        data: { uploadLocation: "Post", locationId: latePost.id },
      });

      const link = { connectionId: slack.connectionId, linkNonce: slack.linkNonce };
      const early = yield* get(assetPath({ ...link, fileId: slack.file.id }));
      const after = yield* get(assetPath({ ...link, fileId: late.id }));

      expect(early.status).toBe(302);
      expect(after.status).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "serves files on chat messages the viewer shows and hides the rest",
    Effect.fn(function* () {
      const get = yield* makeViewClient;

      const { teamId, connectionId, linkNonce } = yield* seedConnection;
      const link = { connectionId, linkNonce };

      const conversation = yield* seedChatConversation({
        teamId,
        title: "Launch brief",
        createdAt: minutesAfterBase(0),
      });
      const loose = yield* seedFileOnMessage({ teamId, minute: 1 });
      const filed = yield* seedFileOnMessage({ teamId, minute: 2, postId: conversation.id });
      const internal = yield* seedFileOnMessage({ teamId, minute: 3, internal: true });
      const unsent = yield* seedFileOnMessage({ teamId, minute: 4, inStream: false });

      const statusOf = (fileId: string) =>
        Effect.map(get(assetPath({ ...link, fileId })), ({ status }) => status);

      expect(yield* statusOf(loose.id)).toBe(302);
      expect(yield* statusOf(filed.id)).toBe(302);
      expect(yield* statusOf(internal.id)).toBe(404);
      expect(yield* statusOf(unsent.id)).toBe(404);
    }, Effect.provide(createTestLayer())),
  );

  it.effect("keeps one reader's burst from starving the rest of the channel", () =>
    Effect.gen(function* () {
      const limiter = yield* RateLimiter.RateLimiter;

      const crowded = yield* seedPostFile();
      const flooded = yield* seedPostFile();
      const spend = (key: string, limit: number) =>
        limiter.consume({
          key,
          limit,
          window: Duration.minutes(1),
          tokens: limit,
          algorithm: "token-bucket",
          onExceeded: "fail",
        });
      const gateFor = (connectionId: string, address: string) =>
        Effect.exit(
          openViewAssetGate({ connectionId, verify: () => true }).pipe(
            Effect.provideService(
              HttpServerRequest.HttpServerRequest,
              HttpServerRequest.fromWeb(
                new Request("http://localhost/connect/asset", {
                  headers: { "x-forwarded-for": address },
                }),
              ),
            ),
          ),
        );

      yield* spend(
        `connect::view-asset-viewer::${crowded.connectionId}::${hashSecret(BUSY_READER)}`,
        CONNECT_VIEW_ASSET_VIEWER_RATE_LIMIT,
      );
      yield* spend(`connect::view-asset::${flooded.connectionId}`, CONNECT_VIEW_ASSET_RATE_LIMIT);

      const busy = yield* gateFor(crowded.connectionId, BUSY_READER);
      const other = yield* gateFor(crowded.connectionId, OTHER_READER);
      const ceiling = yield* gateFor(flooded.connectionId, THIRD_READER);

      expect(busy).toStrictEqual(Exit.fail(TOO_MANY_REQUESTS));
      expect(Exit.isSuccess(other)).toBe(true);
      expect(ceiling).toStrictEqual(Exit.fail(TOO_MANY_REQUESTS));
    }).pipe(Effect.provide(createTestLayer())),
  );
});
