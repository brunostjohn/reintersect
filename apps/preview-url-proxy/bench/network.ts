import type { CDPSession } from "@playwright/test";
import type { NetworkEvent } from "./types.ts";
import { Array, Data, Effect, HashMap, HashSet, Option, pipe, Queue, Record } from "effect";
import { attempt } from "./browser.ts";
import { sumServerTiming } from "./serverTiming.ts";

interface StackTrace {
  readonly callFrames: ReadonlyArray<{ readonly url: string }>;
  readonly parent?: StackTrace;
}

interface Initiator {
  readonly url?: string;
  readonly stack?: StackTrace;
}

type RequestEvent = Data.TaggedEnum.Value<NetworkEvent, "Request">;

const Network = Data.taggedEnum<NetworkEvent>();

const withoutFragment = (url: string) => url.replace(/#.*$/, "");

const isHttp = (url: string) => /^https?:/.test(url);

const stackUrls = (stack: StackTrace | undefined): ReadonlyArray<string> =>
  Option.match(Option.fromNullable(stack), {
    onNone: () => [],
    onSome: (trace) => [...trace.callFrames.map((frame) => frame.url), ...stackUrls(trace.parent)],
  });

const initiatorUrl = (initiator: Initiator) =>
  pipe(
    [initiator.url ?? "", ...stackUrls(initiator.stack)],
    Array.findFirst((url) => url.length > 0),
    Option.map(withoutFragment),
  );

const headerValue = (headers: Record.ReadonlyRecord<string, string>, name: string) =>
  pipe(
    Record.toEntries(headers),
    Array.findFirst(([key]) => key.toLowerCase() === name),
    Option.map(([, value]) => value),
  );

export const watchNetwork = Effect.fn("bench.network.watch")(function* (cdp: CDPSession) {
  const events = yield* Queue.unbounded<NetworkEvent>();

  yield* Effect.sync(() =>
    cdp
      .on("Network.requestWillBeSent", (event) =>
        Queue.unsafeOffer(
          events,
          Network.Request({
            requestId: event.requestId,
            url: withoutFragment(event.request.url),
            parentUrl: initiatorUrl(event.initiator),
          }),
        ),
      )
      .on("Network.requestServedFromCache", (event) =>
        Queue.unsafeOffer(events, Network.ServedFromCache({ requestId: event.requestId })),
      )
      .on("Network.responseReceived", (event) =>
        Queue.unsafeOffer(
          events,
          Network.Response({
            requestId: event.requestId,
            fromCache:
              event.response.fromDiskCache === true || event.response.fromPrefetchCache === true,
            serverTiming: headerValue(event.response.headers, "server-timing"),
          }),
        ),
      )
      .on("Network.loadingFinished", (event) =>
        Queue.unsafeOffer(
          events,
          Network.Finished({
            requestId: event.requestId,
            encodedDataLength: event.encodedDataLength,
          }),
        ),
      ),
  );
  yield* attempt("Network.enable", () => cdp.send("Network.enable"));
  yield* attempt("Network.clearBrowserCache", () => cdp.send("Network.clearBrowserCache"));

  return events;
});

const criticalPathDepth = (requests: ReadonlyArray<RequestEvent>) => {
  const urls = HashSet.fromIterable(requests.map((request) => request.url));
  const parents = pipe(
    requests,
    Array.filterMap((request) =>
      request.parentUrl.pipe(
        Option.filter((parent) => parent !== request.url && HashSet.has(urls, parent)),
        Option.map((parent) => [request.url, parent] as const),
      ),
    ),
    HashMap.fromIterable,
  );
  const depthOf = (url: string, visited: HashSet.HashSet<string>): number =>
    Option.match(
      HashMap.get(parents, url).pipe(Option.filter((parent) => !HashSet.has(visited, parent))),
      {
        onNone: () => 1,
        onSome: (parent) => 1 + depthOf(parent, HashSet.add(visited, url)),
      },
    );

  return Array.reduce(requests, 0, (deepest, request) =>
    Math.max(deepest, depthOf(request.url, HashSet.empty())),
  );
};

export const summarizeNetwork = (events: ReadonlyArray<NetworkEvent>) => {
  const requests = pipe(
    events,
    Array.filter(Network.$is("Request")),
    Array.filter((request) => isHttp(request.url)),
  );
  const requestIds = HashSet.fromIterable(requests.map((request) => request.requestId));
  const ofRequest = (event: { readonly requestId: string }) =>
    HashSet.has(requestIds, event.requestId);
  const responses = pipe(events, Array.filter(Network.$is("Response")), Array.filter(ofRequest));
  const cachedIds = HashSet.fromIterable([
    ...pipe(
      events,
      Array.filter(Network.$is("ServedFromCache")),
      Array.map((event) => event.requestId),
    ),
    ...pipe(
      responses,
      Array.filter((response) => response.fromCache),
      Array.map((response) => response.requestId),
    ),
  ]).pipe(HashSet.intersection(requestIds));

  return {
    requests: requests.length,
    bytes: pipe(
      Array.filter(events, Network.$is("Finished")),
      Array.filter(ofRequest),
      Array.reduce(0, (sum, event) => sum + event.encodedDataLength),
    ),
    fromCache: HashSet.size(cachedIds),
    depth: criticalPathDepth(requests),
    serverTiming: sumServerTiming(
      pipe(
        responses,
        Array.filter((response) => !HashSet.has(cachedIds, response.requestId)),
        Array.filterMap((response) => response.serverTiming),
      ),
    ),
  };
};
