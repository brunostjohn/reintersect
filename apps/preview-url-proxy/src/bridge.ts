import { Headers, HttpServerResponse } from "@effect/platform";
import { PREVIEW_BRIDGE_PATH, PREVIEW_LOCATION_MESSAGE } from "@reintersect/effect/previewUrls";
import { MutableRef, Option } from "effect";

const BRIDGE_TAG = `<script src="${PREVIEW_BRIDGE_PATH}" async></script>`;
const BRIDGE_CACHE_CONTROL = "public, max-age=600";
const BODYLESS_STATUSES: ReadonlySet<number> = new Set([101, 204, 205, 304]);
const REWRITABLE_ENCODINGS: ReadonlySet<string> = new Set(["identity", "gzip", "br"]);

const bridgeScript = (dashboardOrigin: string) => `(() => {
  if (window.parent === window) return;
  const origin = ${JSON.stringify(dashboardOrigin)};
  const type = ${JSON.stringify(PREVIEW_LOCATION_MESSAGE)};
  const loads = { reload: "reload", back_forward: "traverse" };
  const navigation = window.navigation;
  const reported = { path: null, length: history.length };
  const step = (from, to) =>
    from && to && from.index >= 0 && to.index >= 0 ? to.index - from.index : undefined;
  const post = (kind, delta) => {
    const path = location.pathname + location.search + location.hash;
    reported.length = history.length;
    if (path === reported.path) return;
    reported.path = path;
    try {
      window.parent.postMessage({ type, path, navigation: kind, delta }, origin);
    } catch {}
  };
  const loaded = performance.getEntriesByType?.("navigation")?.[0]?.type;
  const activation = navigation?.activation;
  const first = activation?.navigationType ?? loads[loaded] ?? "push";
  if (navigation) {
    navigation.addEventListener("currententrychange", (event) =>
      post(
        event.navigationType ?? "replace",
        event.navigationType === "traverse" ? step(event.from, navigation.currentEntry) : undefined,
      ),
    );
  } else {
    for (const [name, kind] of [["pushState", "push"], ["replaceState", "replace"]]) {
      const original = history[name];
      history[name] = function (...args) {
        const result = original.apply(this, args);
        post(kind);
        return result;
      };
    }
    addEventListener("popstate", () =>
      post(history.length > reported.length ? "push" : "traverse"),
    );
    addEventListener("hashchange", () => post("push"));
  }
  post(first, first === "traverse" ? step(activation?.from, activation?.entry) : undefined);
})();
`;

export const isBridgePath = (pathname: string) => pathname === PREVIEW_BRIDGE_PATH;

export const bridgeResponse = (dashboardUrl: string) =>
  HttpServerResponse.text(bridgeScript(new URL(dashboardUrl).origin), {
    contentType: "text/javascript; charset=utf-8",
    headers: { "cache-control": BRIDGE_CACHE_CONTROL, "x-content-type-options": "nosniff" },
  });

const framed = (headers: Headers.Headers) =>
  Option.exists(Headers.get(headers, "sec-fetch-dest"), (dest) => dest === "iframe");

const rewritable = (coding: string) =>
  REWRITABLE_ENCODINGS.has(coding.split(";")[0].trim().toLowerCase());

const rewritableAcceptEncoding = (headers: Headers.Headers) =>
  Headers.get(headers, "accept-encoding").pipe(
    Option.map((value) =>
      value
        .split(",")
        .filter(rewritable)
        .map((coding) => coding.trim())
        .join(", "),
    ),
    Option.filter((value) => value !== ""),
    Option.getOrUndefined,
  );

export const bridgeRequestHeaders = (headers: Headers.Headers) =>
  framed(headers)
    ? Headers.set(
        Headers.remove(headers, ["if-none-match", "if-modified-since", "accept-encoding"]),
        "accept-encoding",
        rewritableAcceptEncoding(headers) ?? "identity",
      )
    : headers;

export const bridgeResponseHeaders = (headers: Headers.Headers) =>
  Headers.set(
    Headers.remove(headers, "content-length"),
    "vary",
    Headers.get(headers, "vary").pipe(
      Option.map((value) => `${value}, Sec-Fetch-Dest`),
      Option.getOrElse(() => "Sec-Fetch-Dest"),
    ),
  );

interface InjectsBridgeOptions {
  readonly method: string;
  readonly requestHeaders: Headers.Headers;
  readonly status: number;
  readonly responseHeaders: Headers.Headers;
}

export const injectsBridge = ({
  method,
  requestHeaders,
  status,
  responseHeaders,
}: InjectsBridgeOptions) =>
  method !== "HEAD" &&
  framed(requestHeaders) &&
  !BODYLESS_STATUSES.has(status) &&
  (status < 300 || status >= 400) &&
  Option.match(Headers.get(responseHeaders, "content-encoding"), {
    onNone: () => true,
    onSome: rewritable,
  }) &&
  Option.exists(
    Headers.get(responseHeaders, "content-type"),
    (value) => value.split(";")[0].trim().toLowerCase() === "text/html",
  );

export const withBridge = (response: Response) => {
  const injected = MutableRef.make(false);

  // biome-ignore lint/correctness/noUndeclaredVariables: HTMLRewriter is a Workers runtime global.
  return new HTMLRewriter()
    .on("head", {
      element: (head) => {
        if (MutableRef.getAndSet(injected, true)) return;

        head.prepend(BRIDGE_TAG, { html: true });
      },
    })
    .onDocument({
      end: (end) => {
        if (!MutableRef.get(injected)) end.append(BRIDGE_TAG, { html: true });
      },
    })
    .transform(response);
};
