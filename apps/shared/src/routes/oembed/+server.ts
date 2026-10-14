import type { Config } from "@sveltejs/adapter-vercel";
import type { RequestHandler } from "./$types";
import { json } from "@sveltejs/kit";
import { Effect, Option } from "effect";
import { oembedWidth, parseOembedPageUrl, publicLinkOembed } from "$lib/publicLinks/oembed";
import { publicLinkTitle } from "$lib/publicLinks/summary";
import { sharedOrigin } from "$lib/server/deployment";
import { readSharedPublicLink } from "$lib/server/publicLinkApi";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

const OEMBED_FORMAT = "json";

const OEMBED_RESPONSE_HEADERS = { "cache-control": "public, max-age=300" };

const emptyResponse = (status: number) => new Response(null, { status });

const oembedResponse = Effect.fn("shared.publicLink.oembed")(
  function* (query: URLSearchParams) {
    const shareOrigin = yield* Effect.orDie(sharedOrigin);

    if ((query.get("format") ?? OEMBED_FORMAT) !== OEMBED_FORMAT) return emptyResponse(501);

    const page = parseOembedPageUrl({ url: query.get("url"), shareOrigin });

    if (Option.isNone(page)) return emptyResponse(400);

    const link = yield* readSharedPublicLink(page.value);

    return json(
      publicLinkOembed({
        origin: shareOrigin,
        ...page.value,
        title: publicLinkTitle(link),
        width: oembedWidth(query.get("maxwidth")),
      }),
      { headers: OEMBED_RESPONSE_HEADERS },
    );
  },
  Effect.catchTags({
    SharedPublicLinkMissingError: () => Effect.succeed(emptyResponse(404)),
    SharedPublicLinkUnavailableError: () => Effect.succeed(emptyResponse(503)),
  }),
);

export const GET: RequestHandler = ({ url }) => runShared(oembedResponse(url.searchParams));
