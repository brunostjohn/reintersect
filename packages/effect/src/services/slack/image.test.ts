import { HttpClient, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { ConfigProvider, Effect, Exit, Fiber, Layer, Ref, TestClock } from "effect";
import { SlackApiError, SlackPlatformCause, SlackRateLimitedError } from "#errors/slack";
import { Slack } from "./service";

const EMOJI_URL = "https://emoji.slack-edge.com/T1/partyparrot/abc123.png";

const SLACK_DEFAULT_AVATAR_URL = "https://a.slack-edge.com/df10d/img/avatars/ava_0001-192.png";

const GRAVATAR_URL = `https://secure.gravatar.com/avatar/0123456789abcdef.jpg?s=192&d=${encodeURIComponent(SLACK_DEFAULT_AVATAR_URL)}`;

const PROXIED_DEFAULT_AVATAR_URL =
  "https://i2.wp.com/a.slack-edge.com/df10d/img/avatars/ava_0001-192.png";

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]);

interface SentRequest {
  readonly url: string;
  readonly authorization: string | undefined;
}

interface DownloadOptions {
  readonly url?: string;
  readonly maxBytes?: number;
  readonly config?: ReadonlyArray<readonly [string, string]>;
}

const png = (bytes: Uint8Array = PNG_BYTES) =>
  new Response(bytes.slice().buffer, { headers: { "content-type": "image/png" } });

const redirectTo = (location: string) => () =>
  new Response(null, { status: 302, headers: { location } });

const imageFailure = (code: string) =>
  Exit.fail(
    new SlackApiError({ operation: "imageDownload", cause: new SlackPlatformCause({ code }) }),
  );

const download = (
  responses: ReadonlyArray<() => Response>,
  { url = EMOJI_URL, maxBytes = 1024, config = [] }: DownloadOptions = {},
) =>
  Effect.gen(function* () {
    const requests = yield* Ref.make<ReadonlyArray<SentRequest>>([]);
    const queue = yield* Ref.make(responses);

    const client = HttpClient.make((request) =>
      Effect.gen(function* () {
        const [next, ...rest] = yield* Ref.get(queue);

        yield* Ref.set(queue, rest);
        yield* Ref.update(requests, (sent) => [
          ...sent,
          { url: request.url, authorization: request.headers.authorization },
        ]);

        return next === undefined
          ? yield* Effect.die("No stubbed image response left")
          : HttpClientResponse.fromWeb(request, next());
      }),
    );

    const fiber = yield* Effect.gen(function* () {
      const slack = yield* Slack;

      return yield* slack.downloadImage({ url, maxBytes });
    }).pipe(
      Effect.provide(
        Slack.Default.pipe(
          Layer.provide(Layer.succeed(HttpClient.HttpClient, client)),
          Layer.provide(
            Layer.setConfigProvider(
              ConfigProvider.fromMap(new Map([["SLACK_IMPORT_CLIENT_ID", "client-1"], ...config])),
            ),
          ),
        ),
      ),
      Effect.exit,
      Effect.fork,
    );

    yield* TestClock.adjust("5 minutes");

    return { result: yield* Fiber.join(fiber), requests: yield* Ref.get(requests) };
  });

describe("Slack image downloads", () => {
  it.effect("downloads a raster image from the emoji CDN without credentials", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([() => png()]);

      expect(Exit.isSuccess(result)).toBe(true);
      if (Exit.isSuccess(result)) {
        expect(result.value.contentType).toBe("image/png");
        expect(Array.from(result.value.bytes)).toEqual(Array.from(PNG_BYTES));
      }
      expect(requests).toEqual([{ url: EMOJI_URL, authorization: undefined }]);
    }),
  );

  it.effect("normalises an image/jpg content type to jpeg", () =>
    Effect.gen(function* () {
      const { result } = yield* download([
        () => new Response(PNG_BYTES, { headers: { "content-type": "Image/JPG; charset=binary" } }),
      ]);

      expect(Exit.map(result, ({ contentType }) => contentType)).toStrictEqual(
        Exit.succeed("image/jpeg"),
      );
    }),
  );

  it.effect.each([
    ["a non-Slack host", "https://169.254.169.254/latest/meta-data"],
    ["plain http to the emoji CDN", "http://emoji.slack-edge.com/T1/parrot/abc.png"],
    ["a lookalike host", "https://emoji.slack-edge.com.evil.test/parrot.png"],
    ["a malformed URL", "not a url"],
    ["plain http to Gravatar", "http://secure.gravatar.com/avatar/abc.jpg"],
    ["another Gravatar host", "https://www.gravatar.com/avatar/abc.jpg"],
    ["a Gravatar lookalike host", "https://secure.gravatar.com.evil.test/avatar/abc.jpg"],
    ["the image proxy for a non-Slack image", "https://i2.wp.com/169.254.169.254/meta-data"],
    ["the image proxy for a lookalike host", "https://i2.wp.com/a.slack-edge.com.evil.test/a.png"],
  ])("refuses %s before sending a request", ([, url]) =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([() => png()], { url });

      expect(result).toStrictEqual(imageFailure("forbidden"));
      expect(requests).toEqual([]);
    }),
  );

  it.effect("accepts the configured fake Slack origin", () =>
    Effect.gen(function* () {
      const { result } = yield* download([() => png()], {
        url: "http://127.0.0.1:4555/emoji/parrot.png",
        config: [["SLACK_API_BASE_URL", "http://127.0.0.1:4555/"]],
      });

      expect(Exit.isSuccess(result)).toBe(true);
    }),
  );

  it.effect("follows a redirect that stays on Slack hosts", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([
        () =>
          new Response(null, {
            status: 302,
            headers: { location: "https://a.slack-edge.com/emoji/parrot.png" },
          }),
        () => png(),
      ]);

      expect(Exit.isSuccess(result)).toBe(true);
      expect(requests.map(({ url }) => url)).toEqual([
        EMOJI_URL,
        "https://a.slack-edge.com/emoji/parrot.png",
      ]);
    }),
  );

  it.effect("downloads a Gravatar avatar", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([() => png()], { url: GRAVATAR_URL });

      expect(Exit.isSuccess(result)).toBe(true);
      expect(requests).toEqual([{ url: GRAVATAR_URL, authorization: undefined }]);
    }),
  );

  it.effect.each([
    [
      "through the Gravatar image proxy",
      `${PROXIED_DEFAULT_AVATAR_URL}?ssl=1`,
      PROXIED_DEFAULT_AVATAR_URL,
    ],
    ["straight to the Slack CDN", SLACK_DEFAULT_AVATAR_URL, SLACK_DEFAULT_AVATAR_URL],
  ])("follows the Gravatar default avatar redirect %s", ([, location, requested]) =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([redirectTo(location), () => png()], {
        url: GRAVATAR_URL,
      });

      expect(Exit.isSuccess(result)).toBe(true);
      expect(requests.map(({ url }) => url)).toEqual([GRAVATAR_URL, requested]);
    }),
  );

  it.effect("refuses a Gravatar redirect through the image proxy to a non-Slack image", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download(
        [redirectTo("https://i2.wp.com/evil.test/avatar.png?ssl=1"), () => png()],
        { url: GRAVATAR_URL },
      );

      expect(result).toStrictEqual(imageFailure("forbidden"));
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("refuses a redirect that leaves Slack hosts", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([
        () =>
          new Response(null, {
            status: 302,
            headers: { location: "https://169.254.169.254/latest/meta-data" },
          }),
        () => png(),
      ]);

      expect(result).toStrictEqual(imageFailure("forbidden"));
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect.each([404, 410])("treats a %i as not found", (status) =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([() => new Response("gone", { status })]);

      expect(result).toStrictEqual(imageFailure("file_not_found"));
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("refuses a declared length over the cap before reading the body", () =>
    Effect.gen(function* () {
      const { result } = yield* download(
        [
          () =>
            new Response(new Uint8Array(16), {
              headers: { "content-type": "image/png", "content-length": "16" },
            }),
        ],
        { maxBytes: 8 },
      );

      expect(result).toStrictEqual(imageFailure("too_large"));
    }),
  );

  it.effect("stops reading once an undeclared body passes the cap", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([() => png(new Uint8Array(16))], {
        maxBytes: 8,
      });

      expect(result).toStrictEqual(imageFailure("too_large"));
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("refuses an HTML page as an unsupported type", () =>
    Effect.gen(function* () {
      const { result } = yield* download([
        () =>
          new Response("<html>Sign in</html>", {
            headers: { "content-type": "text/html; charset=utf-8" },
          }),
      ]);

      expect(result).toStrictEqual(imageFailure("unsupported_type"));
    }),
  );

  it.effect("waits out a short rate limit before succeeding", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([
        () => new Response("slow down", { status: 429, headers: { "retry-after": "7" } }),
        () => png(),
      ]);

      expect(Exit.isSuccess(result)).toBe(true);
      expect(requests).toHaveLength(2);
    }),
  );

  it.effect("returns a long rate limit to the caller with its Retry-After", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([
        () => new Response("slow down", { status: 429, headers: { "retry-after": "120" } }),
      ]);

      expect(result).toStrictEqual(
        Exit.fail(new SlackRateLimitedError({ operation: "imageDownload", retryAfterMs: 120_000 })),
      );
      expect(requests).toHaveLength(1);
    }),
  );

  it.effect("retries a server error before succeeding", () =>
    Effect.gen(function* () {
      const { result, requests } = yield* download([
        () => new Response("unavailable", { status: 503 }),
        () => png(),
      ]);

      expect(Exit.isSuccess(result)).toBe(true);
      expect(requests).toHaveLength(2);
    }),
  );
});
