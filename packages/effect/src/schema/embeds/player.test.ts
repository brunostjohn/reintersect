import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { parseEmbedUrl } from "./parse";
import { embedIframeOrigin, embedPlayerUrl } from "./player";
import { isIframeEmbed } from "./target";

const iframeTarget = (url: string) =>
  parseEmbedUrl(url).pipe(Option.filter(isIframeEmbed), Option.getOrThrow);

const LIGHT = { theme: "light", autoplay: false } as const;
const DARK_AUTOPLAY = { theme: "dark", autoplay: true } as const;

describe("embedPlayerUrl", () => {
  it.each([
    [
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
      LIGHT,
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1",
    ],
    [
      "https://youtu.be/dQw4w9WgXcQ?t=1m30s",
      DARK_AUTOPLAY,
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&playsinline=1&autoplay=1&start=90",
    ],
    [
      "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184?sid=x",
      LIGHT,
      "https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184?hideEmbedTopBar=true&hide_owner=true&hide_share=true",
    ],
    [
      "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184",
      DARK_AUTOPLAY,
      "https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184?hideEmbedTopBar=true&hide_owner=true&hide_share=true&autoplay=1",
    ],
    [
      "https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=abc",
      LIGHT,
      "https://open.spotify.com/embed/track/4uLU6hMCjMI75M1A2tKUQC?utm_source=generator",
    ],
    [
      "https://open.spotify.com/album/4uLU6hMCjMI75M1A2tKUQC",
      DARK_AUTOPLAY,
      "https://open.spotify.com/embed/album/4uLU6hMCjMI75M1A2tKUQC?utm_source=generator&theme=0",
    ],
    [
      "https://music.apple.com/us/album/some-slug/1440818839",
      LIGHT,
      "https://embed.music.apple.com/us/album/some-slug/1440818839?theme=light",
    ],
    [
      "https://music.apple.com/fr/album/caf%C3%A9/1440818839?i=1440818840",
      DARK_AUTOPLAY,
      "https://embed.music.apple.com/fr/album/caf%C3%A9/1440818839?i=1440818840&theme=dark",
    ],
    [
      "https://x.com/jack/status/20",
      LIGHT,
      "https://platform.twitter.com/embed/Tweet.html?id=20&theme=light&dnt=true",
    ],
    [
      "https://twitter.com/jack/status/20/photo/1",
      DARK_AUTOPLAY,
      "https://platform.twitter.com/embed/Tweet.html?id=20&theme=dark&dnt=true",
    ],
    [
      "https://www.instagram.com/p/C1a2b3c4D5e/",
      LIGHT,
      "https://www.instagram.com/p/C1a2b3c4D5e/embed/",
    ],
    [
      "https://www.instagram.com/reels/C1a2b3c4D5e/",
      DARK_AUTOPLAY,
      "https://www.instagram.com/reel/C1a2b3c4D5e/embed/",
    ],
  ])("plays %s with %o", (url, options, playerUrl) => {
    expect(embedPlayerUrl(iframeTarget(url), options)).toBe(playerUrl);
  });
});

describe("embedIframeOrigin", () => {
  it.each([
    ["https://youtu.be/dQw4w9WgXcQ", "https://www.youtube-nocookie.com"],
    ["https://www.loom.com/embed/0281766fa2d04bb788eaf19e65135184", "https://www.loom.com"],
    ["https://open.spotify.com/show/4uLU6hMCjMI75M1A2tKUQC", "https://open.spotify.com"],
    ["https://music.apple.com/us/song/some-slug/1440818840", "https://embed.music.apple.com"],
    ["https://x.com/jack/status/20", "https://platform.twitter.com"],
    ["https://www.instagram.com/tv/C1a2b3c4D5e/", "https://www.instagram.com"],
  ])("reads messages from %s at %s, the player's own origin", (url, origin) => {
    const target = iframeTarget(url);

    expect(embedIframeOrigin(target)).toBe(origin);
    expect(new URL(embedPlayerUrl(target, LIGHT)).origin).toBe(origin);
  });
});
