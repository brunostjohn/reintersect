import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type {
  ReintersectCircleConversationsInput,
  ReintersectConversationRepliesInput,
  ReintersectCreateReplyInput,
  ReintersectDocumentCallOptions,
  ReintersectPageInput,
  ReintersectResolvedClientOptions,
  ReintersectService,
  ReintersectSubrepliesInput,
  ReintersectUpdateReplyInput,
} from "./types";
import { HttpApiClient, HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { ReintersectApi } from "@reintersect/api";
import { Effect, FiberRef, Option, ParseResult } from "effect";
import { makeAssetFormData } from "./assets";
import { prepareReplyDocument } from "./document";
import {
  DEFAULT_ASSET_TIMEOUT_MILLISECONDS,
  makeReintersectApiUnknownError,
  mapReintersectTransport,
  runReintersectRequest,
  withReintersectTimeout,
} from "./transport";

const pageParams = (input: ReintersectPageInput | undefined) => ({
  ...(input?.cursor === undefined ? {} : { cursor: input.cursor }),
  ...(input?.limit === undefined ? {} : { limit: input.limit }),
});

const mapResponseDecodeError = (status: Option.Option<number>, error: ParseResult.ParseError) =>
  Option.match(status, {
    onNone: () => error,
    onSome: (value) =>
      value >= 200 && value < 300 ? error : makeReintersectApiUnknownError(value),
  });

export const makeReintersectService = Effect.fn("ReintersectClient.makeService")(function* (
  options: ReintersectResolvedClientOptions,
  family: ReintersectRenderFamily,
) {
  const httpClient = yield* HttpClient.HttpClient;
  const responseStatus = yield* FiberRef.make(Option.none<number>());

  const client = yield* HttpApiClient.make(ReintersectApi, {
    baseUrl: options.baseUrl,
    transformClient: (baseClient) =>
      baseClient.pipe(
        HttpClient.mapRequest(HttpClientRequest.bearerToken(options.apiKey)),
        HttpClient.mapRequest(HttpClientRequest.setHeader("x-reintersect-product", "sdk")),
        HttpClient.tap((response) => FiberRef.set(responseStatus, Option.some(response.status))),
      ),
    transformResponse: (response) =>
      response.pipe(
        Effect.catchIf(ParseResult.isParseError, (error) =>
          FiberRef.get(responseStatus).pipe(
            Effect.flatMap((status) => Effect.fail(mapResponseDecodeError(status, error))),
          ),
        ),
      ),
  });
  const uploadSemaphore = yield* Effect.makeSemaphore(4);

  const resetResponseStatus = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
    Effect.locally(effect, responseStatus, Option.none());

  const request = Effect.fn("ReintersectClient.request")(
    <A, E, R>(effect: Effect.Effect<A, E, R>, operation: string) =>
      runReintersectRequest(effect, operation).pipe(resetResponseStatus),
  );
  const upload = Effect.fn("ReintersectClient.files.upload")(function* (
    asset: Parameters<typeof makeAssetFormData>[0],
  ) {
    const payload = yield* makeAssetFormData(asset);
    return yield* uploadSemaphore.withPermits(1)(
      runReintersectRequest(
        client.files.upload({ payload }),
        "files.upload",
        DEFAULT_ASSET_TIMEOUT_MILLISECONDS,
      ).pipe(resetResponseStatus),
    );
  });
  const listReplies = Effect.fn("ReintersectClient.replies.list")(function* (
    input: ReintersectConversationRepliesInput,
  ) {
    return yield* request(
      client.replies.list({
        path: { conversationId: input.conversationId },
        urlParams: pageParams(input),
      }),
      "replies.list",
    );
  });
  const listSubreplies = Effect.fn("ReintersectClient.replies.listSubreplies")(function* (
    input: ReintersectSubrepliesInput,
  ) {
    return yield* request(
      client.replies.listSubreplies({
        path: { replyId: input.replyId },
        urlParams: pageParams(input),
      }),
      "replies.listSubreplies",
    );
  });

  return {
    identity: {
      whoami: Effect.fn("ReintersectClient.identity.whoami")(() =>
        request(client.identity.whoami(), "identity.whoami"),
      ),
    },
    circles: {
      list: Effect.fn("ReintersectClient.circles.list")((input?: ReintersectPageInput) =>
        request(client.circles.list({ urlParams: pageParams(input) }), "circles.list"),
      ),
      get: Effect.fn("ReintersectClient.circles.get")((input: { readonly slug: string }) =>
        request(client.circles.get({ path: input }), "circles.get"),
      ),
    },
    conversations: {
      list: Effect.fn("ReintersectClient.conversations.list")(
        (input: ReintersectCircleConversationsInput) =>
          request(
            client.conversations.list({
              path: { slug: input.slug },
              urlParams: pageParams(input),
            }),
            "conversations.list",
          ),
      ),
      get: Effect.fn("ReintersectClient.conversations.get")(
        (input: { readonly conversationId: string }) =>
          request(client.conversations.get({ path: input }), "conversations.get"),
      ),
    },
    replies: {
      list: listReplies,
      listSubreplies,
      get: Effect.fn("ReintersectClient.replies.get")((input: { readonly replyId: string }) =>
        request(client.replies.get({ path: input }), "replies.get"),
      ),
      create: Effect.fn("ReintersectClient.replies.create")(function* (
        input: ReintersectCreateReplyInput,
        documentOptions?: ReintersectDocumentCallOptions,
      ) {
        const content = yield* prepareReplyDocument(input.content, {
          ...documentOptions,
          family,
          upload,
        });

        return yield* request(
          client.replies.create({
            path: { conversationId: input.conversationId },
            payload: {
              content,
              ...(input.parentReplyId === undefined ? {} : { parentReplyId: input.parentReplyId }),
            },
          }),
          "replies.create",
        );
      }),
      update: Effect.fn("ReintersectClient.replies.update")(function* (
        input: ReintersectUpdateReplyInput,
        documentOptions?: ReintersectDocumentCallOptions,
      ) {
        const content = yield* prepareReplyDocument(input.content, {
          ...documentOptions,
          family,
          upload,
        });

        return yield* request(
          client.replies.update({ path: { replyId: input.replyId }, payload: { content } }),
          "replies.update",
        );
      }),
    },
    files: {
      get: Effect.fn("ReintersectClient.files.get")((input: { readonly fileId: string }) =>
        request(client.files.get({ path: input }), "files.get"),
      ),
      download: Effect.fn("ReintersectClient.files.download")(function* (input: {
        readonly fileId: string;
      }) {
        const file = yield* request(client.files.get({ path: input }), "files.download");
        const bytes = yield* httpClient.get(file.downloadUrl).pipe(
          Effect.flatMap(HttpClientResponse.filterStatusOk),
          Effect.flatMap((response) => response.arrayBuffer),
          Effect.map((buffer) => new Uint8Array(buffer)),
          mapReintersectTransport,
          (download) =>
            withReintersectTimeout(download, "files.download", DEFAULT_ASSET_TIMEOUT_MILLISECONDS),
        );
        return { bytes, file };
      }),
    },
  } satisfies ReintersectService;
});
