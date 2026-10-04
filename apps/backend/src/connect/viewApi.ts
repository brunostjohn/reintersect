import { HttpApiBuilder } from "@effect/platform";
import { Layer, Option, pipe } from "effect";
import { Api } from "#api";
import { ScreenStudioShares } from "#routes/screenStudio/shares";
import { loadViewConversation } from "./view";
import { serveViewAsset } from "./viewAsset";
import { loadViewCallRecap } from "./viewCallRecap";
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

export const ConnectViewApiLive = HttpApiBuilder.group(Api, "ConnectView", (handlers) =>
  handlers
    .handle("circle", ({ path }) => loadViewCircle(path))
    .handle("conversations", ({ path, urlParams: { direction, limit, ...params } }) =>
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
    )
    .handle("conversation", ({ path }) => loadViewConversation(path))
    .handle("replies", ({ path, urlParams: { limit, ...params } }) =>
      loadViewReplies({
        ...path,
        request: viewWindowRequest(params),
        limit: limit ?? CONNECT_VIEW_DEFAULT_PAGE_SIZE,
      }),
    )
    .handle("callRecap", ({ path }) => loadViewCallRecap(path))
    .handle("start", ({ path }) => startViewConversion(path))
    .handle("opened", ({ path, payload }) => recordViewOpened({ ...path, opened: payload }))
    .handle("asset", ({ path }) => serveViewAsset(path))
    .handle("screenStudio", ({ path }) => serveViewScreenStudio(path))
    .handle("linkImage", ({ path }) => serveViewLinkImage(path)),
).pipe(Layer.provide(ScreenStudioShares.Default));
