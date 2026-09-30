import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { normalizeLinkUrl } from "#links/index";
import { parseEmbedUrl } from "./parse";

const YOUTUBE_ID = "dQw4w9WgXcQ";
const LOOM_ID = "0281766fa2d04bb788eaf19e65135184";
const SCREEN_STUDIO_ID = "ZwyKdN4t";
const SPOTIFY_ID = "4uLU6hMCjMI75M1A2tKUQC";
const APPLE_PLAYLIST_ID = "pl.f4d106fed2bd41149aaacabb233eb5eb";
const INSTAGRAM_CODE = "C1a2b3c4D5e";

const youtube = (startSeconds: number | null, shape = "video") => ({
  _tag: "youtube",
  id: YOUTUBE_ID,
  startSeconds,
  shape,
});

const loom = { _tag: "loom", id: LOOM_ID };

const spotify = (kind: string) => ({ _tag: "spotify", kind, id: SPOTIFY_ID });

const x = { _tag: "x", statusId: "1850000000000000000" };

const instagram = (kind: string) => ({ _tag: "instagram", kind, code: INSTAGRAM_CODE });

describe("parseEmbedUrl", () => {
  it.each([
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}`, youtube(null)],
    [`https://youtube.com/watch?v=${YOUTUBE_ID}&t=1m30s`, youtube(90)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=90`, youtube(90)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=90s`, youtube(90)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&start=90`, youtube(90)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&si=abc&list=PLx1`, youtube(null)],
    [`https://m.youtube.com/watch?v=${YOUTUBE_ID}&t=1h2m3s`, youtube(3723)],
    [`https://WWW.YouTube.com/watch?v=${YOUTUBE_ID}&t=45s`, youtube(45)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=0`, youtube(null)],
    [`https://www.youtube.com/watch?v=${YOUTUBE_ID}&t=soon&start=12`, youtube(12)],
    [`https://youtu.be/${YOUTUBE_ID}?t=42&si=x`, youtube(42)],
    [`https://youtu.be/${YOUTUBE_ID}?t=2m`, youtube(120)],
    [`https://www.youtube.com/shorts/${YOUTUBE_ID}?feature=share`, youtube(null, "short")],
    [`https://www.youtube.com/live/${YOUTUBE_ID}?si=x`, youtube(null)],
    [`https://www.youtube.com/embed/${YOUTUBE_ID}?start=45`, youtube(45)],
    [`https://music.youtube.com/watch?v=${YOUTUBE_ID}&list=RDAMVM`, youtube(null)],
    [`https://www.youtube-nocookie.com/embed/${YOUTUBE_ID}`, youtube(null)],
    [`https://www.loom.com/share/${LOOM_ID}`, loom],
    [`https://www.loom.com/share/${LOOM_ID}?sid=4f2a`, loom],
    [`https://loom.com/share/${LOOM_ID}/`, loom],
    [`https://www.loom.com/share/Weekly-demo-${LOOM_ID}`, loom],
    [`https://www.loom.com/embed/${LOOM_ID}`, loom],
    [
      `https://screen.studio/share/${SCREEN_STUDIO_ID}`,
      { _tag: "screenStudio", id: SCREEN_STUDIO_ID },
    ],
    [
      `https://screen.studio/share/${SCREEN_STUDIO_ID}/`,
      { _tag: "screenStudio", id: SCREEN_STUDIO_ID },
    ],
    [`https://open.spotify.com/track/${SPOTIFY_ID}?si=abc`, spotify("track")],
    [`https://open.spotify.com/intl-de/album/${SPOTIFY_ID}`, spotify("album")],
    [`https://open.spotify.com/embed/playlist/${SPOTIFY_ID}`, spotify("playlist")],
    [`https://open.spotify.com/episode/${SPOTIFY_ID}`, spotify("episode")],
    [`https://open.spotify.com/show/${SPOTIFY_ID}/`, spotify("show")],
    [`https://open.spotify.com/artist/${SPOTIFY_ID}`, spotify("artist")],
    [
      "https://music.apple.com/us/album/some-slug/1440818839",
      {
        _tag: "appleMusic",
        storefront: "us",
        kind: "album",
        path: "album/some-slug/1440818839",
        trackId: null,
      },
    ],
    [
      "https://music.apple.com/us/album/some-slug/1440818839?i=1440818840",
      {
        _tag: "appleMusic",
        storefront: "us",
        kind: "album",
        path: "album/some-slug/1440818839",
        trackId: "1440818840",
      },
    ],
    [
      `https://music.apple.com/gb/playlist/todays-hits/${APPLE_PLAYLIST_ID}`,
      {
        _tag: "appleMusic",
        storefront: "gb",
        kind: "playlist",
        path: `playlist/todays-hits/${APPLE_PLAYLIST_ID}`,
        trackId: null,
      },
    ],
    [
      "https://music.apple.com/us/song/some-slug/1440818840",
      {
        _tag: "appleMusic",
        storefront: "us",
        kind: "song",
        path: "song/some-slug/1440818840",
        trackId: null,
      },
    ],
    [
      "https://embed.music.apple.com/fr/album/caf%C3%A9/1440818839?i=nope",
      {
        _tag: "appleMusic",
        storefront: "fr",
        kind: "album",
        path: "album/caf%C3%A9/1440818839",
        trackId: null,
      },
    ],
    [`https://x.com/jack/status/${x.statusId}`, x],
    [`https://twitter.com/jack/status/${x.statusId}?s=20`, x],
    [`https://mobile.twitter.com/jack/status/${x.statusId}`, x],
    [`https://x.com/jack/status/${x.statusId}/photo/1`, x],
    [`https://x.com/jack/status/${x.statusId}/video/1`, x],
    [`https://www.instagram.com/p/${INSTAGRAM_CODE}/`, instagram("post")],
    [`https://www.instagram.com/reel/${INSTAGRAM_CODE}/?igsh=abc`, instagram("reel")],
    [`https://www.instagram.com/reels/${INSTAGRAM_CODE}/`, instagram("reel")],
    [`https://instagram.com/tv/${INSTAGRAM_CODE}`, instagram("post")],
    [`https://www.instagram.com/some.user/p/${INSTAGRAM_CODE}/`, instagram("post")],
  ])("parses %s", (url, target) => {
    expect(Option.getOrUndefined(parseEmbedUrl(url))).toStrictEqual(target);
  });

  it.each([
    "https://www.youtube.com/@handle",
    "https://www.youtube.com/channel/UCuAXFkgsw1L7xaCfnd5JJOw",
    "https://www.youtube.com/results?search_query=cats",
    "https://www.youtube.com/playlist?list=PLx1",
    "https://www.youtube.com/watch?list=PLx1",
    "https://www.youtube.com/watch?v=tooshort",
    `https://www.youtube.com/${YOUTUBE_ID}`,
    `http://www.youtube.com/watch?v=${YOUTUBE_ID}`,
    `https://www.youtube.com:8443/watch?v=${YOUTUBE_ID}`,
    `https://youtube.com.example.com/watch?v=${YOUTUBE_ID}`,
    `https://example.com/watch?v=${YOUTUBE_ID}`,
    `ftp://youtube.com/watch?v=${YOUTUBE_ID}`,
    "https://www.loom.com/share/not-a-loom-id",
    "https://www.loom.com/looms/videos",
    "https://screen.studio/",
    "https://screen.studio/share/ab",
    "https://spotify.link/abc123",
    "https://open.spotify.com/user/someone",
    `https://open.spotify.com/podcast/${SPOTIFY_ID}`,
    "https://open.spotify.com/track/short",
    "https://music.apple.com/us/artist/some-artist/1440818839",
    "https://music.apple.com/usa/album/some-slug/1440818839",
    "https://music.apple.com/us/playlist/todays-hits/1440818839",
    "https://x.com/jack",
    "https://x.com/jack/status/not-a-number",
    "https://twitter.com/jack/likes",
    "https://www.instagram.com/some.user/",
    "https://www.instagram.com/explore/tags/cats/",
    "javascript:alert(1)",
    "not a url",
  ])("rejects %s", (url) => {
    expect(Option.isNone(parseEmbedUrl(url))).toBe(true);
  });

  it.each([
    [
      `https://youtu.be/${YOUTUBE_ID}?t=42&si=abc&utm_source=share&fbclid=x`,
      `https://youtu.be/${YOUTUBE_ID}?t=42&si=abc`,
    ],
    [
      `https://open.spotify.com/track/${SPOTIFY_ID}?si=abc&utm_medium=copy`,
      `https://open.spotify.com/track/${SPOTIFY_ID}?si=abc`,
    ],
    [
      `https://www.instagram.com/reel/${INSTAGRAM_CODE}/?igsh=abc&utm_source=ig_web`,
      `https://www.instagram.com/reel/${INSTAGRAM_CODE}/?igsh=abc`,
    ],
  ])("still parses %s once normalization strips tracking params", (url, normalized) => {
    expect(normalizeLinkUrl(url)).toBe(normalized);
    expect(parseEmbedUrl(normalized)).toStrictEqual(parseEmbedUrl(url));
    expect(Option.isSome(parseEmbedUrl(normalized))).toBe(true);
  });
});
