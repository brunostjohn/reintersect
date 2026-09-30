import type { LinkPage } from "@reintersect/effect/services";
import { HttpApi, HttpLayerRouter, HttpServer } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import {
  LinkTimeoutError,
  LinkTooLargeError,
  LinkUpstreamStatusError,
} from "@reintersect/effect/errors";
import { LinkFetcher } from "@reintersect/effect/services";
import { Array, Context, Effect, Layer, Ref } from "effect";
import { vi } from "vitest";
import { ScreenStudioEmbedApi } from "#api";
import { ScreenStudioEmbedApiLive } from "#routes/screenStudio/embedApi";

vi.mock("#middleware/index", async () => {
  const definition = await import("#middleware/org/definition");
  const seedIds = await import("@reintersect/database/seedIds");
  const { Effect: TestEffect, Layer: TestLayer } = await import("effect");

  const orgAndMember = new definition.OrgAndMember({
    org: { id: seedIds.REINTERSECT_ORG_ID, name: "Reintersect" },
    member: {
      id: seedIds.BRUNO_MEMBER_ID,
      role: "owner",
      userId: seedIds.BRUNO_USER_ID,
      organizationId: seedIds.REINTERSECT_ORG_ID,
      createdAt: new Date("2026-01-01T00:00:00.000Z"),
    },
    session: { userId: seedIds.BRUNO_USER_ID, activeOrganizationId: seedIds.REINTERSECT_ORG_ID },
    user: { id: seedIds.BRUNO_USER_ID, email: "bruno@example.com" },
  });

  return {
    CurrentOrgAndMember: definition.CurrentOrgAndMember,
    OrgMiddlewareLive: TestLayer.succeed(
      definition.OrgMiddleware,
      TestEffect.succeed(orgAndMember),
    ),
  };
});

const ScreenStudioTestApi = HttpApi.make("Api").add(ScreenStudioEmbedApi);

const SHARE_ID = "ZwyKdN4t";
const MEDIA_HOST = "screen-studio-shareable-links.67aa83ffa7fb557cd114a7156fca4e73";
const MEDIA_ORIGIN = `https://${MEDIA_HOST}.r2.cloudflarestorage.com`;
const SIGNED_VIDEO = `${MEDIA_ORIGIN}/${SHARE_ID}-video.mp4?X-Amz-Expires=7200&X-Amz-Signature=abc`;
const SIGNED_POSTER = `${MEDIA_ORIGIN}/${SHARE_ID}-thumbnail.jpg?X-Amz-Expires=604800&X-Amz-Signature=def`;

const SHARE_HTML = [
  `<meta property="og:video" content="${MEDIA_ORIGIN}/${SHARE_ID}-video.mp4?X-Amz-Expires=7200&amp;X-Amz-Signature=abc"/>`,
  `<meta property="og:video:secure_url" content="${MEDIA_ORIGIN}/${SHARE_ID}-video.mp4?X-Amz-Expires=7200&amp;X-Amz-Signature=abc"/>`,
  `<meta property="og:image" content="${MEDIA_ORIGIN}/${SHARE_ID}-thumbnail.jpg?X-Amz-Expires=604800&amp;X-Amz-Signature=def"/>`,
  `<meta property="og:video:width" content="1920"/><meta property="og:video:height" content="1080"/>`,
].join("\n");

type PageAnswer = Effect.Effect<
  LinkPage,
  LinkTimeoutError | LinkTooLargeError | LinkUpstreamStatusError
>;

const shareUrl = (shareId: string) => `https://screen.studio/share/${shareId}`;

const embedPath = (shareId: string, media: "video" | "poster") =>
  `/link/embed/screen-studio/${shareId}/${media}`;

const htmlPage = (shareId: string, html: string): PageAnswer =>
  Effect.succeed({
    finalUrl: shareUrl(shareId),
    contentType: "text/html; charset=utf-8",
    kind: "html",
    html,
    truncated: false,
  });

const videoOnlyHtml = (video: string) => `<meta property="og:video" content="${video}"/>`;

const makeScreenStudioClient = Effect.fn("test.makeScreenStudioClient")(function* (
  pages: Readonly<Record<string, PageAnswer>>,
) {
  const fetches = yield* Ref.make<ReadonlyArray<string>>(Array.empty());

  const fetcher = LinkFetcher.make({
    fetchPage: (url: string) =>
      Ref.update(fetches, Array.append(url)).pipe(
        Effect.zipRight(pages[url] ?? Effect.die(new Error("Unexpected page fetch"))),
      ),
    fetchImage: () => Effect.die(new Error("Unexpected image fetch")),
  });
  const { handler, dispose } = HttpLayerRouter.toWebHandler(
    HttpLayerRouter.addHttpApi(ScreenStudioTestApi).pipe(
      Layer.provide(ScreenStudioEmbedApiLive),
      Layer.provide(
        Layer.mergeAll(
          Layer.succeedContext(
            Context.make(LinkFetcher, fetcher) as Context.Context<
              Layer.Layer.Context<typeof ScreenStudioEmbedApiLive>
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

describe("Screen Studio embed routes", () => {
  it.scoped("redirects to the signed video and poster and reuses the parsed share", () =>
    Effect.gen(function* () {
      const client = yield* makeScreenStudioClient({
        [shareUrl(SHARE_ID)]: htmlPage(SHARE_ID, SHARE_HTML),
      });

      const video = yield* client.get(embedPath(SHARE_ID, "video"));
      const repeat = yield* client.get(embedPath(SHARE_ID, "video"));
      const poster = yield* client.get(embedPath(SHARE_ID, "poster"));

      expect(video.status).toBe(302);
      expect(video.headers.get("location")).toBe(SIGNED_VIDEO);
      expect(video.headers.get("cache-control")).toBe("private, max-age=300");
      expect(video.headers.get("referrer-policy")).toBe("no-referrer");
      expect(repeat.status).toBe(302);
      expect(repeat.headers.get("location")).toBe(SIGNED_VIDEO);
      expect(poster.status).toBe(302);
      expect(poster.headers.get("location")).toBe(SIGNED_POSTER);
      expect(poster.headers.get("cache-control")).toBe("private, max-age=300");
      expect(yield* client.fetches).toEqual([shareUrl(SHARE_ID)]);
    }),
  );

  it.scoped("rejects malformed share ids before fetching", () =>
    Effect.gen(function* () {
      const client = yield* makeScreenStudioClient({});

      const responses = yield* Effect.forEach(["abc", "bad-id!", "a".repeat(33)], (shareId) =>
        client.get(embedPath(shareId, "video")),
      );

      expect(Array.map(responses, ({ status }) => status)).toEqual([400, 400, 400]);
      expect(yield* client.fetches).toEqual([]);
    }),
  );

  it.scoped("returns not found for media outside the allowlisted host and share path", () =>
    Effect.gen(function* () {
      const rejected = [
        { shareId: "Evil0001", video: "https://evil.example.com/Evil0001-video.mp4" },
        {
          shareId: "Evil0002",
          video:
            "https://screen-studio-shareable-links.nothex.r2.cloudflarestorage.com/Evil0002-video.mp4",
        },
        {
          shareId: "Evil0003",
          video: `https://${MEDIA_HOST}.r2.cloudflarestorage.com.evil.test/Evil0003-video.mp4`,
        },
        {
          shareId: "Evil0004",
          video: `http://${MEDIA_HOST}.r2.cloudflarestorage.com/Evil0004-video.mp4`,
        },
        { shareId: "Evil0005", video: `${MEDIA_ORIGIN}:8443/Evil0005-video.mp4` },
        { shareId: "Evil0006", video: `${MEDIA_ORIGIN}/${SHARE_ID}-video.mp4` },
      ];
      const client = yield* makeScreenStudioClient(
        Object.fromEntries(
          Array.map(rejected, ({ shareId, video }) => [
            shareUrl(shareId),
            htmlPage(shareId, videoOnlyHtml(video)),
          ]),
        ),
      );

      const responses = yield* Effect.forEach(rejected, ({ shareId }) =>
        client.get(embedPath(shareId, "video")),
      );

      expect(Array.map(responses, ({ status }) => status)).toEqual(Array.map(rejected, () => 404));
      expect(Array.map(responses, (response) => response.headers.get("location"))).toEqual(
        Array.map(rejected, () => null),
      );
    }),
  );

  it.scoped("returns not found for a missing share, a page without video, or no poster", () =>
    Effect.gen(function* () {
      const client = yield* makeScreenStudioClient({
        [shareUrl("Gone0001")]: Effect.fail(
          new LinkUpstreamStatusError({ host: "screen.studio", status: 404, message: "Gone" }),
        ),
        [shareUrl("Empty001")]: htmlPage("Empty001", "<title>Screen Studio</title>"),
        [shareUrl("NoPoster")]: htmlPage(
          "NoPoster",
          videoOnlyHtml(`${MEDIA_ORIGIN}/NoPoster-video.mp4?X-Amz-Signature=abc`),
        ),
      });

      const gone = yield* client.get(embedPath("Gone0001", "video"));
      const empty = yield* client.get(embedPath("Empty001", "poster"));
      const video = yield* client.get(embedPath("NoPoster", "video"));
      const poster = yield* client.get(embedPath("NoPoster", "poster"));

      expect(gone.status).toBe(404);
      expect(empty.status).toBe(404);
      expect(video.status).toBe(302);
      expect(video.headers.get("location")).toBe(
        `${MEDIA_ORIGIN}/NoPoster-video.mp4?X-Amz-Signature=abc`,
      );
      expect(poster.status).toBe(404);
    }),
  );

  it.scoped("returns bad gateway when Screen Studio cannot be reached or read", () =>
    Effect.gen(function* () {
      const client = yield* makeScreenStudioClient({
        [shareUrl("Slow0001")]: Effect.fail(
          new LinkTimeoutError({ host: "screen.studio", message: "Timed out" }),
        ),
        [shareUrl("Down0001")]: Effect.fail(
          new LinkUpstreamStatusError({ host: "screen.studio", status: 503, message: "Down" }),
        ),
        [shareUrl("Huge0001")]: Effect.fail(
          new LinkTooLargeError({ host: "screen.studio", limitBytes: 1024, message: "Too large" }),
        ),
      });

      const slow = yield* client.get(embedPath("Slow0001", "video"));
      const down = yield* client.get(embedPath("Down0001", "poster"));
      const huge = yield* client.get(embedPath("Huge0001", "video"));

      expect(slow.status).toBe(502);
      expect(down.status).toBe(502);
      expect(huge.status).toBe(502);
    }),
  );
});
