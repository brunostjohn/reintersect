import type { AnalyticsService, LinkPage, Mux, S3Service } from "@reintersect/effect/services";
import { RateLimiter } from "@effect/experimental";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { createId } from "@paralleldrive/cuid2";
import { PrismaService } from "@reintersect/database";
import {
  BRUNO_MEMBER_ID,
  FABIA_MEMBER_ID,
  REINTERSECT_ORG_ID,
} from "@reintersect/database/seedIds";
import { connectViewReferenceKey, parseWebReferenceUrl, webRef } from "@reintersect/effect/schema";
import { LinkFetcher } from "@reintersect/effect/services";
import {
  deriveViewItemMediaKey,
  viewAssetVariantPath,
  viewItemMediaPath,
} from "@reintersect/effect/utils";
import { Array, Context, Effect, Layer, Option, Ref } from "effect";
import { createServerTestLayer } from "#__test__/index";
import { ConnectViewApi } from "#api";
import { rotateLink } from "./link";
import { BRUNO_OWNER_FABIA_MEMBER, BRUNO_PAID, seedHostCircle } from "./testFixtures";
import { loadViewConversation } from "./view";
import { ConnectViewApiLive } from "./viewApi";
import { loadViewReplies } from "./viewReplies";
import { minutesAfterBase, seedConnection, seedPost, seedReply } from "./viewTestFixtures";
import { ViewWindowRequest } from "./viewWindow";

const ViewTestApi = HttpApi.make("Api").add(ConnectViewApi);

const createTestLayer = () =>
  Layer.mergeAll(
    createServerTestLayer({ seed: true }),
    RateLimiter.layer.pipe(Layer.provide(RateLimiter.layerStoreMemory)),
  );

const SHARE_ID = "ZwyKdN4t";

const OTHER_SHARE_ID = "Qp7Lm2Xa";

const MEDIA_ORIGIN =
  "https://screen-studio-shareable-links.67aa83ffa7fb557cd114a7156fca4e73.r2.cloudflarestorage.com";

const SIGNED_VIDEO = `${MEDIA_ORIGIN}/${SHARE_ID}-video.mp4?X-Amz-Signature=abc`;

const SIGNED_POSTER = `${MEDIA_ORIGIN}/${SHARE_ID}-thumbnail.jpg?X-Amz-Signature=def`;

const APHRODITE = "https://aphrodite.cdn.reintersect.com";

const screenStudioPage = (shareId: string) => `https://screen.studio/share/${shareId}`;

const SHARE_PAGES: Readonly<Record<string, Effect.Effect<LinkPage>>> = {
  [screenStudioPage(SHARE_ID)]: Effect.succeed<LinkPage>({
    finalUrl: screenStudioPage(SHARE_ID),
    contentType: "text/html; charset=utf-8",
    kind: "html",
    html: `<meta property="og:video" content="${SIGNED_VIDEO}"/><meta property="og:image" content="${SIGNED_POSTER}"/>`,
    truncated: false,
  }),
};

const makeViewClient = Effect.gen(function* () {
  const services = yield* Effect.context<
    AnalyticsService | Mux | PrismaService | RateLimiter.RateLimiter | S3Service
  >();

  const fetches = yield* Ref.make<ReadonlyArray<string>>(Array.empty());
  const fetcher = LinkFetcher.make({
    fetchPage: (url: string) =>
      Ref.update(fetches, Array.append(url)).pipe(
        Effect.zipRight(SHARE_PAGES[url] ?? Effect.die(new Error("Unexpected page fetch"))),
      ),
    fetchImage: () => Effect.die(new Error("Unexpected image fetch")),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ViewTestApi).pipe(
      Layer.provide(ConnectViewApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            Context.add(services, LinkFetcher, fetcher) as Context.Context<
              Layer.Layer.Context<typeof ConnectViewApiLive>
            >,
          ),
          HttpServer.layerContext,
        ),
      ),
    ),
    { disableLogger: true },
  );

  yield* Effect.addFinalizer(() => Effect.promise(dispose));

  return {
    fetches: Ref.get(fetches),
    get: (path: string) =>
      Effect.promise(() =>
        handler(new Request(`http://localhost${path}`, { redirect: "manual" }), Context.empty()),
      ),
  };
});

const webIdentifier = (url: string) =>
  Option.getOrThrow(Option.fromNullable(parseWebReferenceUrl(url))).identifier;

const webAttrs = (url: string, title: string | null) => ({
  provider: "web",
  identifier: webIdentifier(url),
  url,
  title,
});

const embedBlock = (shareId: string) => ({
  type: "referenceBlock",
  attrs: webAttrs(screenStudioPage(shareId), null),
});

const linkChip = (url: string) => ({
  type: "paragraph",
  content: [{ type: "externalReference", attrs: webAttrs(url, "Notes") }],
});

const documentOf = (...content: ReadonlyArray<object>) => ({ type: "doc", content: [...content] });

interface SeedCrawledPageOptions {
  readonly url: string;
  readonly crawlStatus: "ready" | "pending";
}

const seedCrawledPage = Effect.fn("test.seedCrawledPage")(function* ({
  url,
  crawlStatus,
}: SeedCrawledPageOptions) {
  const db = yield* PrismaService;

  const identifier = webIdentifier(url);
  const imageKey = `web/pages/${createId()}/0123456789abcdef`;
  const webPage = yield* db.webPage.create({
    data: {
      normalizedUrl: identifier,
      url,
      imageKey,
      imageWidth: 1200,
      imageHeight: 630,
      imageTransformedAt: new Date(),
    },
  });

  yield* db.connectorResource.create({
    data: {
      organizationId: REINTERSECT_ORG_ID,
      provider: "Web",
      externalRef: webRef(identifier),
      url,
      title: "Launch notes",
      description: "What shipped this week",
      details: {
        _tag: "web",
        version: 1,
        webPageId: webPage.id,
        host: "example.com",
        crawlStatus,
        siteName: "Example",
        image: { key: imageKey, width: 1200, height: 630 },
      },
      syncedAt: new Date(),
      webPageId: webPage.id,
    },
  });

  return { webPageId: webPage.id, imageKey };
});

interface MediaPathOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly itemId: string;
}

interface ScreenStudioPathOptions extends MediaPathOptions {
  readonly shareId: string;
  readonly media: "video" | "poster";
}

const screenStudioPath = ({ shareId, media, ...item }: ScreenStudioPathOptions) =>
  `${viewItemMediaPath({ ...item, kind: "screen-studio", mediaId: shareId })}/${media}`;

const linkImagePath = (options: MediaPathOptions, webPageId: string) =>
  viewItemMediaPath({ ...options, kind: "link-image", mediaId: webPageId });

const seedSharedLinks = Effect.gen(function* () {
  const link = yield* seedConnection;

  const pageUrl = `https://example.com/launch-${createId()}`;
  const pendingUrl = `https://example.com/draft-${createId()}`;
  const page = yield* seedCrawledPage({ url: pageUrl, crawlStatus: "ready" });

  yield* seedCrawledPage({ url: pendingUrl, crawlStatus: "pending" });

  const post = yield* seedPost({
    teamId: link.teamId,
    authorId: BRUNO_MEMBER_ID,
    title: "Launch demo",
    createdAt: minutesAfterBase(0),
    content: documentOf(embedBlock(SHARE_ID), linkChip(pageUrl), linkChip(pendingUrl)),
  });

  return { ...link, post, page, pageUrl, pendingUrl };
});

const errorTag = (response: Response) =>
  Effect.promise(() => response.json()).pipe(Effect.map((body) => body._tag));

describe("connect viewer link media", () => {
  it.scoped(
    "lists Screen Studio media and crawled previews for the links each page shows",
    Effect.fn(function* () {
      const { connectionId, key, linkNonce, post, page, pageUrl, pendingUrl } =
        yield* seedSharedLinks;

      const reply = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Second take",
        content: documentOf(embedBlock(OTHER_SHARE_ID)),
      });
      const conversation = yield* loadViewConversation({ connectionId, key, postId: post.id });
      const replies = yield* loadViewReplies({
        connectionId,
        key,
        postId: post.id,
        request: ViewWindowRequest.Head(),
        limit: 10,
      });
      const postMedia = { connectionId, linkNonce, itemId: post.id };
      const replyMedia = { connectionId, linkNonce, itemId: reply.id };
      const imageBase = linkImagePath(postMedia, page.webPageId);
      const pageKey = connectViewReferenceKey({
        provider: "web",
        identifier: webIdentifier(pageUrl),
      });
      const pendingKey = connectViewReferenceKey({
        provider: "web",
        identifier: webIdentifier(pendingUrl),
      });

      expect(conversation.resources.screenStudio).toStrictEqual({
        [SHARE_ID]: {
          videoUrl: screenStudioPath({ ...postMedia, shareId: SHARE_ID, media: "video" }),
          posterUrl: screenStudioPath({ ...postMedia, shareId: SHARE_ID, media: "poster" }),
        },
      });
      expect(conversation.resources.references[pageKey]).toStrictEqual({
        provider: "web",
        kind: "page",
        title: "Notes",
        url: pageUrl,
        identifier: webIdentifier(pageUrl),
        preview: {
          webPageId: page.webPageId,
          title: "Launch notes",
          description: "What shipped this week",
          siteName: "Example",
          image: {
            width: 1200,
            height: 630,
            url: imageBase,
            variants: Array.flatMap([320, 768, 1200], (width) =>
              Array.map(["avif", "webp"] as const, (format) => ({
                width,
                format,
                url: viewAssetVariantPath({ base: imageBase, width, format }),
              })),
            ),
          },
        },
      });
      expect(conversation.resources.references[pendingKey]).toStrictEqual({
        provider: "web",
        kind: "page",
        title: "Notes",
        url: pendingUrl,
        identifier: webIdentifier(pendingUrl),
      });
      expect(replies.resources.screenStudio).toStrictEqual({
        [OTHER_SHARE_ID]: {
          videoUrl: screenStudioPath({ ...replyMedia, shareId: OTHER_SHARE_ID, media: "video" }),
          posterUrl: screenStudioPath({ ...replyMedia, shareId: OTHER_SHARE_ID, media: "poster" }),
        },
      });
      expect(JSON.stringify(conversation)).not.toContain(page.imageKey);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "redirects to the signed Screen Studio video and poster of an embed in scope",
    Effect.fn(function* () {
      const client = yield* makeViewClient;

      const { connectionId, linkNonce, post } = yield* seedSharedLinks;
      const postMedia = { connectionId, linkNonce, itemId: post.id };
      const video = yield* client.get(
        screenStudioPath({ ...postMedia, shareId: SHARE_ID, media: "video" }),
      );
      const poster = yield* client.get(
        screenStudioPath({ ...postMedia, shareId: SHARE_ID, media: "poster" }),
      );

      expect(video.status).toBe(302);
      expect(video.headers.get("location")).toBe(SIGNED_VIDEO);
      expect(video.headers.get("cache-control")).toBe("private, max-age=300");
      expect(video.headers.get("referrer-policy")).toBe("no-referrer");
      expect(video.headers.get("vary")).toBe("Origin");
      expect(poster.status).toBe(302);
      expect(poster.headers.get("location")).toBe(SIGNED_POSTER);
      expect(yield* client.fetches).toStrictEqual([screenStudioPage(SHARE_ID)]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses Screen Studio media outside the link and keys from before a rotation",
    Effect.fn(function* () {
      const client = yield* makeViewClient;

      const { connectionId, linkNonce, post } = yield* seedSharedLinks;
      const internal = yield* seedReply({
        postId: post.id,
        authorId: FABIA_MEMBER_ID,
        createdAt: minutesAfterBase(1),
        text: "Only for us",
        internal: true,
        content: documentOf(embedBlock(SHARE_ID)),
      });
      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Board demo",
        createdAt: minutesAfterBase(2),
        content: documentOf(embedBlock(SHARE_ID)),
      });
      const video = (itemId: string, shareId: string) =>
        screenStudioPath({ connectionId, linkNonce, itemId, shareId, media: "video" });
      const wrongKey = deriveViewItemMediaKey({
        nonce: linkNonce,
        kind: "link-image",
        itemId: post.id,
        mediaId: SHARE_ID,
      });

      const wrong = yield* client.get(
        `/connect/screen-studio/${connectionId}/${wrongKey}/${post.id}/${SHARE_ID}/video`,
      );
      const internalReply = yield* client.get(video(internal.id, SHARE_ID));
      const otherShare = yield* client.get(video(post.id, OTHER_SHARE_ID));
      const otherCircle = yield* client.get(video(privatePost.id, SHARE_ID));
      const before = video(post.id, SHARE_ID);

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      const rotated = yield* client.get(before);

      expect(wrong.status).toBe(404);
      expect(yield* errorTag(wrong)).toBe("ConnectLinkInvalidError");
      expect(internalReply.status).toBe(404);
      expect(yield* errorTag(internalReply)).toBe("NotFoundError");
      expect(otherShare.status).toBe(404);
      expect(otherCircle.status).toBe(404);
      expect(rotated.status).toBe(404);
      expect(yield* errorTag(rotated)).toBe("ConnectLinkInvalidError");
      expect(yield* client.fetches).toStrictEqual([]);
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "redirects to the stored preview image rung of a crawled link in scope",
    Effect.fn(function* () {
      const client = yield* makeViewClient;

      const { connectionId, linkNonce, post, page } = yield* seedSharedLinks;
      const base = linkImagePath({ connectionId, linkNonce, itemId: post.id }, page.webPageId);
      const response = yield* client.get(
        viewAssetVariantPath({ base, width: 768, format: "webp" }),
      );

      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe(`${APHRODITE}/${page.imageKey}__v/w768.webp`);
      expect(response.headers.get("cache-control")).toMatch(/^private, max-age=\d{6,}$/);
      expect(response.headers.get("vary")).toBe("Origin");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "refuses preview images of links outside the item and keys from before a rotation",
    Effect.fn(function* () {
      const client = yield* makeViewClient;

      const { teamId, connectionId, linkNonce, post, page } = yield* seedSharedLinks;
      const privateUrl = `https://example.com/board-${createId()}`;
      const privatePage = yield* seedCrawledPage({ url: privateUrl, crawlStatus: "ready" });
      const privateCircleId = yield* seedHostCircle(BRUNO_OWNER_FABIA_MEMBER);
      const privatePost = yield* seedPost({
        teamId: privateCircleId,
        authorId: BRUNO_MEMBER_ID,
        title: "Board pack",
        createdAt: minutesAfterBase(1),
        content: documentOf(linkChip(privateUrl)),
      });
      const quiet = yield* seedPost({
        teamId,
        authorId: BRUNO_MEMBER_ID,
        title: "No links here",
        createdAt: minutesAfterBase(2),
      });
      const media = (itemId: string) => ({ connectionId, linkNonce, itemId });

      const otherCircle = yield* client.get(
        linkImagePath(media(privatePost.id), privatePage.webPageId),
      );
      const notLinked = yield* client.get(linkImagePath(media(quiet.id), page.webPageId));
      const unrelatedPage = yield* client.get(linkImagePath(media(post.id), privatePage.webPageId));
      const before = linkImagePath(media(post.id), page.webPageId);

      yield* rotateLink({ connectionId, paid: BRUNO_PAID });

      const rotated = yield* client.get(before);

      expect(otherCircle.status).toBe(404);
      expect(yield* errorTag(otherCircle)).toBe("NotFoundError");
      expect(notLinked.status).toBe(404);
      expect(unrelatedPage.status).toBe(404);
      expect(rotated.status).toBe(404);
      expect(yield* errorTag(rotated)).toBe("ConnectLinkInvalidError");
    }, Effect.provide(createTestLayer())),
  );

  it.scoped(
    "keeps serving link media after the Slack peer disconnects",
    Effect.fn(function* () {
      const db = yield* PrismaService;
      const client = yield* makeViewClient;

      const { connectionId, linkNonce, slackPeerId, post, page } = yield* seedSharedLinks;
      const postMedia = { connectionId, linkNonce, itemId: post.id };

      yield* db.teamConnectionPeer.update({
        where: { id: slackPeerId },
        data: { status: "disconnected", disconnectedAt: minutesAfterBase(5) },
      });

      const video = yield* client.get(
        screenStudioPath({ ...postMedia, shareId: SHARE_ID, media: "video" }),
      );
      const image = yield* client.get(linkImagePath(postMedia, page.webPageId));

      expect(video.status).toBe(302);
      expect(image.status).toBe(302);
    }, Effect.provide(createTestLayer())),
  );
});
