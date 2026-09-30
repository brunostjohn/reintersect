import { Array, Option, Schema } from "effect";
import { parseLinkUrl } from "#links/index";
import { EmbedTargetSchema } from "./target";

const SECONDS_PER_MINUTE = 60;
const SECONDS_PER_HOUR = 3600;
const YOUTU_BE_HOST = "youtu.be";
const YOUTUBE_START_PARAMS: ReadonlyArray<string> = ["t", "start"];
const YOUTUBE_TIME_PATTERN = /^(?:(?<hours>\d+)h)?(?:(?<minutes>\d+)m)?(?:(?<seconds>\d+)s?)?$/u;
const YOUTUBE_WATCH_PATH = /^\/watch\/?$/u;
const YOUTUBE_VIDEO_PATH = /^\/(?<route>shorts|live|embed)\/(?<id>[^/]+)\/?$/u;
const YOUTU_BE_PATH = /^\/(?<id>[^/]+)\/?$/u;
const LOOM_PATH = /^\/(?:share|embed)\/(?:[\w-]*-)?(?<id>[^/-]+)\/?$/u;
const SCREEN_STUDIO_PATH = /^\/share\/(?<id>[^/]+)\/?$/u;
const SPOTIFY_PATH =
  /^\/(?:embed\/)?(?:intl-[a-z]{2,3}(?:-[a-z]{2,4})?\/)?(?<kind>[a-z]+)\/(?<id>[^/]+)\/?$/u;
const APPLE_MUSIC_PATH =
  /^\/(?<storefront>[^/]+)\/(?<path>(?<kind>[a-z]+)\/(?:[^/]+\/)?[^/]+)\/?$/u;
const APPLE_MUSIC_TRACK_PARAM = /^\d+$/u;
const X_PATH = /^\/\w{1,15}\/status\/(?<statusId>[^/]+)(?:\/(?:photo|video)\/\d+)?\/?$/u;
const INSTAGRAM_PATH = /^\/(?:[\w.]{1,30}\/)?(?<route>p|reels?|tv)\/(?<code>[^/]+)\/?$/u;
const INSTAGRAM_POST_ROUTES: ReadonlyArray<string> = ["p", "tv"];

interface EmbedHost {
  readonly hostnames: ReadonlyArray<string>;
  readonly candidate: (url: URL) => Option.Option<unknown>;
}

const pathGroups = (pattern: RegExp, url: URL) =>
  Option.fromNullable(pattern.exec(url.pathname)?.groups);

const timeSeconds = (value: string) =>
  Option.fromNullable(YOUTUBE_TIME_PATTERN.exec(value)?.groups).pipe(
    Option.map(
      ({ hours, minutes, seconds }) =>
        Number(hours ?? 0) * SECONDS_PER_HOUR +
        Number(minutes ?? 0) * SECONDS_PER_MINUTE +
        Number(seconds ?? 0),
    ),
    Option.filter((total) => total > 0 && Number.isSafeInteger(total)),
  );

const youtubeVideo = (url: URL) =>
  url.hostname === YOUTU_BE_HOST
    ? pathGroups(YOUTU_BE_PATH, url).pipe(Option.map(({ id }) => ({ id, shape: "video" })))
    : Option.firstSomeOf([
        Option.liftPredicate(url.pathname, (pathname) => YOUTUBE_WATCH_PATH.test(pathname)).pipe(
          Option.flatMap(() => Option.fromNullable(url.searchParams.get("v"))),
          Option.map((id) => ({ id, shape: "video" })),
        ),
        pathGroups(YOUTUBE_VIDEO_PATH, url).pipe(
          Option.map(({ id, route }) => ({ id, shape: route === "shorts" ? "short" : "video" })),
        ),
      ]);

const EMBED_HOSTS: ReadonlyArray<EmbedHost> = [
  {
    hostnames: [
      "youtube.com",
      "www.youtube.com",
      "m.youtube.com",
      "music.youtube.com",
      "youtube-nocookie.com",
      "www.youtube-nocookie.com",
      YOUTU_BE_HOST,
    ],
    candidate: (url) =>
      youtubeVideo(url).pipe(
        Option.map((video) => ({
          _tag: "youtube",
          ...video,
          startSeconds: Option.getOrNull(
            Array.findFirst(YOUTUBE_START_PARAMS, (name) =>
              Option.fromNullable(url.searchParams.get(name)).pipe(Option.flatMap(timeSeconds)),
            ),
          ),
        })),
      ),
  },
  {
    hostnames: ["loom.com", "www.loom.com"],
    candidate: (url) =>
      pathGroups(LOOM_PATH, url).pipe(Option.map(({ id }) => ({ _tag: "loom", id }))),
  },
  {
    hostnames: ["screen.studio", "www.screen.studio"],
    candidate: (url) =>
      pathGroups(SCREEN_STUDIO_PATH, url).pipe(
        Option.map(({ id }) => ({ _tag: "screenStudio", id })),
      ),
  },
  {
    hostnames: ["open.spotify.com"],
    candidate: (url) =>
      pathGroups(SPOTIFY_PATH, url).pipe(
        Option.map(({ id, kind }) => ({ _tag: "spotify", kind, id })),
      ),
  },
  {
    hostnames: ["music.apple.com", "embed.music.apple.com"],
    candidate: (url) =>
      pathGroups(APPLE_MUSIC_PATH, url).pipe(
        Option.map(({ kind, path, storefront }) => ({
          _tag: "appleMusic",
          storefront,
          kind,
          path,
          trackId: Option.fromNullable(url.searchParams.get("i")).pipe(
            Option.filter((trackId) => APPLE_MUSIC_TRACK_PARAM.test(trackId)),
            Option.getOrNull,
          ),
        })),
      ),
  },
  {
    hostnames: [
      "x.com",
      "www.x.com",
      "mobile.x.com",
      "twitter.com",
      "www.twitter.com",
      "mobile.twitter.com",
    ],
    candidate: (url) =>
      pathGroups(X_PATH, url).pipe(Option.map(({ statusId }) => ({ _tag: "x", statusId }))),
  },
  {
    hostnames: ["instagram.com", "www.instagram.com", "m.instagram.com"],
    candidate: (url) =>
      pathGroups(INSTAGRAM_PATH, url).pipe(
        Option.map(({ code, route }) => ({
          _tag: "instagram",
          kind: INSTAGRAM_POST_ROUTES.includes(route) ? "post" : "reel",
          code,
        })),
      ),
  },
];

export const parseEmbedUrl = (url: string) =>
  parseLinkUrl(url).pipe(
    Option.filter((parsed) => parsed.protocol === "https:" && parsed.port === ""),
    Option.flatMap((parsed) =>
      Array.findFirst(EMBED_HOSTS, ({ candidate, hostnames }) =>
        hostnames.includes(parsed.hostname) ? candidate(parsed) : Option.none(),
      ),
    ),
    Option.flatMap(Schema.decodeUnknownOption(EmbedTargetSchema)),
  );
