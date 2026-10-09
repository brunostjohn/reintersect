import type { RequestEvent } from "@sveltejs/kit";
import type { PublicLinkPageState, PublicLinkRoute } from "$lib/publicLinks/types";
import type { RuntimeLocation } from "$lib/types";
import {
  kindOfSegment,
  publicLinkEmbedPath,
  publicLinkPath,
} from "@reintersect/effect/schema/permalinkUrls";
import { PublicLinkSchema } from "@reintersect/effect/types/publicLink";
import { Effect, Match, Schema } from "effect";
import { SHARED_APPEND_LINK_HEADER, SHARED_STATUS_HEADER } from "$lib/constants";
import { publicLinkOembedUrl } from "$lib/publicLinks/paths";
import { backendUrlFor } from "$lib/serviceOrigins";
import { sharedOrigin } from "./deployment";
import { readSharedPublicLink } from "./publicLinkApi";
import { runShared } from "./runtime";

const OEMBED_LINK_RELATION = 'rel="alternate"; type="application/json+oembed"'; // i18n-ignore: Link header syntax

const publicLinkPage = Effect.fn("shared.publicLink.page")(function* ({
  segment,
  token,
}: PublicLinkRoute) {
  const shareOrigin = yield* Effect.orDie(sharedOrigin);
  const kind = yield* Effect.orDie(kindOfSegment(segment));

  const path = { kind, token };
  const state = yield* readSharedPublicLink(path).pipe(
    Effect.flatMap(Schema.encode(PublicLinkSchema)),
    Effect.map((link) => ({ _tag: "Ready", link }) satisfies PublicLinkPageState),
    Effect.catchTags({
      SharedPublicLinkMissingError: () =>
        Effect.succeed({ _tag: "Missing" } satisfies PublicLinkPageState),
      SharedPublicLinkUnavailableError: ({ reason }) =>
        Effect.succeed({ _tag: "Unavailable", reason } satisfies PublicLinkPageState),
      ParseError: (error) => Effect.die(error),
    }),
  );

  return {
    state,
    shareOrigin,
    pagePath: publicLinkPath(path),
    embedPath: publicLinkEmbedPath(path),
    oembedUrl: publicLinkOembedUrl({ origin: shareOrigin, ...path }),
  };
});

interface PageHeadersOptions {
  readonly state: PublicLinkPageState;
  readonly oembedUrl: string;
}

const pageHeaders = ({ state, oembedUrl }: PageHeadersOptions) =>
  Match.value(state).pipe(
    Match.tagsExhaustive({
      Ready: () => ({ [SHARED_APPEND_LINK_HEADER]: `<${oembedUrl}>; ${OEMBED_LINK_RELATION}` }),
      Missing: () => ({ [SHARED_STATUS_HEADER]: "404" }),
      Unavailable: () => ({ [SHARED_STATUS_HEADER]: "503" }),
    }),
  );

interface LoadPublicLinkPageOptions extends PublicLinkRoute {
  readonly url: RuntimeLocation;
  readonly setHeaders: RequestEvent["setHeaders"];
}

export const loadPublicLinkPage = async ({
  url,
  setHeaders,
  ...route
}: LoadPublicLinkPageOptions) => {
  const page = await runShared(publicLinkPage(route));

  setHeaders(pageHeaders(page));

  return { ...page, backendUrl: backendUrlFor(url) };
};
