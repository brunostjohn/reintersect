import type { IframeEmbedTarget } from "./target";
import type { EmbedPlayerOptions } from "./types";
import { Array, Match, Option } from "effect";

const EMBED_IFRAME_ORIGINS: Readonly<Record<IframeEmbedTarget["_tag"], string>> = {
  youtube: "https://www.youtube-nocookie.com",
  loom: "https://www.loom.com",
  spotify: "https://open.spotify.com",
  appleMusic: "https://embed.music.apple.com",
  x: "https://platform.twitter.com",
  instagram: "https://www.instagram.com",
};

const ENABLED_PARAM = "1";
const SPOTIFY_DARK_THEME_PARAM = "0";

interface PlayerUrlOptions {
  readonly origin: string;
  readonly pathname: string;
  readonly search: Readonly<Record<string, string | null>>;
}

const playerUrl = ({ origin, pathname, search }: PlayerUrlOptions) => {
  const url = new URL(origin);
  const params = Array.filterMap(Object.entries(search), ([name, value]) =>
    Option.map(Option.fromNullable(value), (present) => [name, present]),
  );

  url.pathname = pathname;
  url.search = new URLSearchParams(params).toString();

  return url.toString();
};

export const embedIframeOrigin = (target: IframeEmbedTarget) => EMBED_IFRAME_ORIGINS[target._tag];

export const embedPlayerUrl = (target: IframeEmbedTarget, options: EmbedPlayerOptions) => {
  const origin = embedIframeOrigin(target);
  const autoplay = options.autoplay ? ENABLED_PARAM : null;

  return Match.value(target).pipe(
    Match.tagsExhaustive({
      youtube: ({ id, startSeconds }) =>
        playerUrl({
          origin,
          pathname: `/embed/${id}`,
          search: {
            rel: "0",
            playsinline: ENABLED_PARAM,
            autoplay,
            start: startSeconds === null ? null : String(startSeconds),
          },
        }),
      loom: ({ id }) =>
        playerUrl({
          origin,
          pathname: `/embed/${id}`,
          search: {
            hideEmbedTopBar: "true",
            hide_owner: "true",
            hide_share: "true",
            autoplay,
          },
        }),
      spotify: ({ id, kind }) =>
        playerUrl({
          origin,
          pathname: `/embed/${kind}/${id}`,
          search: {
            utm_source: "generator",
            theme: options.theme === "dark" ? SPOTIFY_DARK_THEME_PARAM : null,
          },
        }),
      appleMusic: ({ path, storefront, trackId }) =>
        playerUrl({
          origin,
          pathname: `/${storefront}/${path}`,
          search: { i: trackId, theme: options.theme },
        }),
      x: ({ statusId }) =>
        playerUrl({
          origin,
          pathname: "/embed/Tweet.html",
          search: { id: statusId, theme: options.theme, dnt: "true" },
        }),
      instagram: ({ code, kind }) =>
        playerUrl({
          origin,
          pathname: `/${kind === "post" ? "p" : "reel"}/${code}/embed/`,
          search: {},
        }),
    }),
  );
};
