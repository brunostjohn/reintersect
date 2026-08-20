import {
  HttpClient,
  type HttpClientRequest,
  HttpClientResponse,
  HttpLayerRouter,
} from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Context, Effect } from "effect";
import { ToolkitLogoProxy } from "#routes/toolkitLogo";

const LOGO_SVG = '<svg xmlns="http://www.w3.org/2000/svg" />';
const PLACEHOLDER_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg"><pattern id="composio-fallback-grid" /></svg>';

interface Upstream {
  readonly calls: string[];
  readonly status?: number;
  readonly body?: string;
}

const stubUpstream = (upstream: Upstream) =>
  Context.make(
    HttpClient.HttpClient,
    HttpClient.make((request: HttpClientRequest.HttpClientRequest) => {
      upstream.calls.push(request.url);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(upstream.body ?? LOGO_SVG, {
            status: upstream.status ?? 200,
            headers: { "content-type": "image/svg+xml" },
          }),
        ),
      );
    }),
  );

const requestLogo = Effect.fn("toolkitLogo.testRequest")(function* (
  path: string,
  upstream: Upstream,
) {
  return yield* Effect.acquireUseRelease(
    Effect.sync(() =>
      HttpLayerRouter.toWebHandler(HttpLayerRouter.addAll([ToolkitLogoProxy]), {
        disableLogger: true,
      }),
    ),
    ({ handler }) =>
      Effect.promise(() => handler(new Request(`http://localhost${path}`), stubUpstream(upstream))),
    ({ dispose }) => Effect.promise(dispose),
  );
});

describe("toolkit logo proxy", () => {
  it.effect("serves the upstream logo under our own immutable cache policy", () =>
    Effect.gen(function* () {
      const upstream = { calls: [] };

      const response = yield* requestLogo("/toolkit-logo/gmail", upstream);

      expect(response.status).toBe(200);
      expect(upstream.calls).toEqual(["https://logos.composio.dev/api/gmail"]);
      expect(response.headers.get("content-type")).toBe("image/svg+xml");
      expect(response.headers.get("cache-control")).toBe("public, max-age=2592000, immutable");
      expect(response.headers.get("vary")).toBe("Origin");
      expect(yield* Effect.promise(() => response.text())).toBe(LOGO_SVG);
    }),
  );

  it.effect("refuses a slug that is not a bare toolkit identifier", () =>
    Effect.gen(function* () {
      const upstream = { calls: [] };

      const traversal = yield* requestLogo("/toolkit-logo/%2E%2E%2Fsecret", upstream);
      const absolute = yield* requestLogo(
        "/toolkit-logo/https%3A%2F%2Fevil.example%2Fsteal",
        upstream,
      );

      expect(traversal.status).toBe(404);
      expect(absolute.status).toBe(404);
      expect(upstream.calls).toEqual([]);
    }),
  );

  it.effect("refuses the upstream placeholder so the client renders its own fallback", () =>
    Effect.gen(function* () {
      const upstream = { calls: [], body: PLACEHOLDER_SVG };

      const response = yield* requestLogo("/toolkit-logo/notatoolkit", upstream);

      expect(response.status).toBe(404);
    }),
  );

  it.effect("reports an upstream failure instead of caching it", () =>
    Effect.gen(function* () {
      const upstream = { calls: [], status: 500 };

      const response = yield* requestLogo("/toolkit-logo/gmail", upstream);

      expect(response.status).toBe(502);
    }),
  );
});
