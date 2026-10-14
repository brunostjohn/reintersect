import type { HttpServerRequest } from "@effect/platform";
import type { ConnectViewBudget, ConnectViewTarget } from "./viewContext";
import { HttpApiBuilder } from "@effect/platform";
import { Effect, Layer, Option, pipe } from "effect";
import { Api } from "#api";
import { requireViewerSession } from "#connect/viewAuth/session";
import { ScreenStudioShares } from "#routes/screenStudio/shares";
import { loadViewConversation } from "./view";
import { serveViewAsset } from "./viewAsset";
import { loadViewCallRecap } from "./viewCallRecap";
import { loadViewChat } from "./viewChatPage";
import { loadViewCircle } from "./viewCircle";
import { loadViewConversations } from "./viewIndex";
import { serveViewLinkImage, serveViewScreenStudio } from "./viewLinkMedia";
import { recordViewOpened } from "./viewOpened";
import { loadViewReplies } from "./viewReplies";
import { startViewConversion } from "./viewStart";
import { type ViewWindowDirection, viewWindowRequest } from "./viewWindow";

const CONNECT_VIEW_DEFAULT_PAGE_SIZE = 50;

const INDEX_DIRECTIONS = {
  older: "forward",
  newer: "backward",
} as const satisfies Record<"older" | "newer", ViewWindowDirection>;

interface SignedInRequest {
  readonly path: ConnectViewTarget;
  readonly request: HttpServerRequest.HttpServerRequest;
  readonly budget?: ConnectViewBudget;
}

const signedIn = ({ path: { connectionId, key }, request, budget }: SignedInRequest) =>
  requireViewerSession({
    connectionId,
    key,
    authorization: request.headers.authorization,
    budget,
  });

export const ConnectViewApiLive = HttpApiBuilder.group(Api, "ConnectView", (handlers) =>
  handlers
    .handle("circle", ({ path, request }) =>
      Effect.zipRight(signedIn({ path, request }), loadViewCircle(path)),
    )
    .handle("conversations", ({ path, request, urlParams: { direction, limit, ...params } }) =>
      Effect.zipRight(
        signedIn({ path, request }),
        loadViewConversations({
          ...path,
          request: viewWindowRequest({
            ...params,
            direction: pipe(
              Option.fromNullable(direction),
              Option.map((indexDirection) => INDEX_DIRECTIONS[indexDirection]),
              Option.getOrUndefined,
            ),
          }),
          limit: limit ?? CONNECT_VIEW_DEFAULT_PAGE_SIZE,
        }),
      ),
    )
    .handle("conversation", ({ path, request }) =>
      Effect.zipRight(signedIn({ path, request }), loadViewConversation(path)),
    )
    .handle("replies", ({ path, request, urlParams: { limit, ...params } }) =>
      Effect.zipRight(
        signedIn({ path, request }),
        loadViewReplies({
          ...path,
          request: viewWindowRequest(params),
          limit: limit ?? CONNECT_VIEW_DEFAULT_PAGE_SIZE,
        }),
      ),
    )
    .handle("chat", ({ path, request, urlParams: { limit, conversation, ...params } }) =>
      Effect.zipRight(
        signedIn({ path, request }),
        loadViewChat({
          ...path,
          request: viewWindowRequest(params),
          limit: limit ?? CONNECT_VIEW_DEFAULT_PAGE_SIZE,
          conversationId: Option.fromNullable(conversation),
        }),
      ),
    )
    .handle("callRecap", ({ path, request }) =>
      Effect.zipRight(signedIn({ path, request }), loadViewCallRecap(path)),
    )
    .handle("start", ({ path, request }) =>
      Effect.zipRight(signedIn({ path, request }), startViewConversion(path)),
    )
    .handle("opened", ({ path, request, payload }) =>
      Effect.zipRight(
        signedIn({ path, request, budget: "opened" }),
        recordViewOpened({ ...path, opened: payload }),
      ),
    )
    .handle("asset", ({ path }) => serveViewAsset(path))
    .handle("screenStudio", ({ path }) => serveViewScreenStudio(path))
    .handle("linkImage", ({ path }) => serveViewLinkImage(path)),
).pipe(Layer.provide(ScreenStudioShares.Default));
