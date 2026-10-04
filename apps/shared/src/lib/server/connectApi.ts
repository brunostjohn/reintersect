import type {
  ConnectCallRecapPathOptions,
  ConnectConversationPathOptions,
  ConnectViewPathOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import { HttpApiClient, HttpClient } from "@effect/platform";
import { Api } from "@reintersect/backend/client";
import { ConnectViewReplyRowSchema } from "@reintersect/effect/schema/connectView";
import { Array, Duration, Effect, Schema } from "effect";
import { sharedBackendUrl } from "./deployment";

const CONNECT_READ_TIMEOUT = Duration.seconds(5);

const REPLY_WINDOW_LIMIT = 1;

export class SharedConnectLinkInvalidError extends Schema.TaggedError<SharedConnectLinkInvalidError>()(
  "SharedConnectLinkInvalidError",
  {},
) {}

export class SharedConnectConversationMissingError extends Schema.TaggedError<SharedConnectConversationMissingError>()(
  "SharedConnectConversationMissingError",
  {},
) {}

export class SharedConnectCallMissingError extends Schema.TaggedError<SharedConnectCallMissingError>()(
  "SharedConnectCallMissingError",
  {},
) {}

export class SharedConnectInviteInvalidError extends Schema.TaggedError<SharedConnectInviteInvalidError>()(
  "SharedConnectInviteInvalidError",
  { reason: Schema.Literal("expired", "consumed", "unknown") },
) {}

export class SharedConnectUnavailableError extends Schema.TaggedError<SharedConnectUnavailableError>()(
  "SharedConnectUnavailableError",
  { reason: Schema.Literal("rateLimited", "upstream", "unreachable", "timeout") },
) {}

const unavailable = (reason: SharedConnectUnavailableError["reason"]) =>
  Effect.fail(new SharedConnectUnavailableError({ reason }));

const timedOut = () => new SharedConnectUnavailableError({ reason: "timeout" });

const withReadTimeout = Effect.timeoutFail({
  duration: CONNECT_READ_TIMEOUT,
  onTimeout: timedOut,
});

const transportFailures = {
  DbError: () => unavailable("upstream"),
  ResponseError: () => unavailable("upstream"),
  RequestError: () => unavailable("unreachable"),
  HttpApiDecodeError: (error: unknown) => Effect.die(error),
  ParseError: (error: unknown) => Effect.die(error),
};

const viewFailures = {
  ...transportFailures,
  ConnectLinkInvalidError: () => Effect.fail(new SharedConnectLinkInvalidError()),
  RateLimitError: () => unavailable("rateLimited"),
  ServiceUnavailable: () => unavailable("upstream"),
};

const connectViewClient = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  return yield* HttpApiClient.group(Api, { group: "ConnectView", baseUrl, httpClient });
});

const connectInviteClient = Effect.gen(function* () {
  const httpClient = yield* HttpClient.HttpClient;
  const baseUrl = yield* Effect.orDie(sharedBackendUrl);

  return yield* HttpApiClient.group(Api, { group: "ConnectInvite", baseUrl, httpClient });
});

export const readConnectCircle = Effect.fn("shared.connect.circle")(function* (
  path: ConnectViewPathOptions,
) {
  const client = yield* connectViewClient;

  return yield* client.circle({ path }).pipe(withReadTimeout);
}, Effect.catchTags(viewFailures));

export const readConnectConversation = Effect.fn("shared.connect.conversation")(
  function* (path: ConnectConversationPathOptions) {
    const client = yield* connectViewClient;

    return yield* client.conversation({ path }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...viewFailures,
    NotFoundError: () => Effect.fail(new SharedConnectConversationMissingError()),
  }),
);

export interface ReadConnectReplyOptions extends ConnectConversationPathOptions {
  readonly replyId: string;
}

export const readConnectReply = Effect.fn("shared.connect.reply")(
  function* ({ replyId, ...path }: ReadConnectReplyOptions) {
    const client = yield* connectViewClient;

    const page = yield* client
      .replies({ path, urlParams: { around: replyId, limit: REPLY_WINDOW_LIMIT } })
      .pipe(withReadTimeout);

    return Array.findFirst(page.items, Schema.is(ConnectViewReplyRowSchema));
  },
  Effect.catchTags({
    ...viewFailures,
    NotFoundError: () => Effect.fail(new SharedConnectConversationMissingError()),
    ConnectViewItemNotFoundError: () => Effect.succeedNone,
  }),
);

export const readConnectCallRecap = Effect.fn("shared.connect.callRecap")(
  function* (path: ConnectCallRecapPathOptions) {
    const client = yield* connectViewClient;

    return yield* client.callRecap({ path }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...viewFailures,
    NotFoundError: () => Effect.fail(new SharedConnectCallMissingError()),
  }),
);

export const readConnectInvite = Effect.fn("shared.connect.invite")(
  function* (token: string) {
    const client = yield* connectInviteClient;

    return yield* client.getConnectInvite({ path: { token } }).pipe(withReadTimeout);
  },
  Effect.catchTags({
    ...transportFailures,
    ConnectInviteInvalidError: ({ reason }) =>
      Effect.fail(new SharedConnectInviteInvalidError({ reason })),
  }),
);
