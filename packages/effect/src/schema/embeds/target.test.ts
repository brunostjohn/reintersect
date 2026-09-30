import type { EmbedTarget } from "./target";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option, Schema } from "effect";
import {
  EMBED_PROVIDERS,
  EmbedTargetSchema,
  embedAspectRatio,
  embedFamily,
  embedFixedHeight,
  isIframeEmbed,
} from "./target";

const SPOTIFY_ID = "4uLU6hMCjMI75M1A2tKUQC";

const youtubeVideo: EmbedTarget = {
  _tag: "youtube",
  id: "dQw4w9WgXcQ",
  startSeconds: null,
  shape: "video",
};
const youtubeShort: EmbedTarget = { ...youtubeVideo, shape: "short" };
const loom: EmbedTarget = { _tag: "loom", id: "0281766fa2d04bb788eaf19e65135184" };
const screenStudio: EmbedTarget = { _tag: "screenStudio", id: "ZwyKdN4t" };
const spotifyTrack: EmbedTarget = { _tag: "spotify", kind: "track", id: SPOTIFY_ID };
const spotifyEpisode: EmbedTarget = { _tag: "spotify", kind: "episode", id: SPOTIFY_ID };
const spotifyAlbum: EmbedTarget = { _tag: "spotify", kind: "album", id: SPOTIFY_ID };
const spotifyArtist: EmbedTarget = { _tag: "spotify", kind: "artist", id: SPOTIFY_ID };
const appleAlbum: EmbedTarget = {
  _tag: "appleMusic",
  storefront: "us",
  kind: "album",
  path: "album/some-slug/1440818839",
  trackId: null,
};
const appleAlbumTrack: EmbedTarget = { ...appleAlbum, trackId: "1440818840" };
const appleSong: EmbedTarget = {
  ...appleAlbum,
  kind: "song",
  path: "song/some-slug/1440818840",
};
const applePlaylist: EmbedTarget = {
  ...appleAlbum,
  kind: "playlist",
  path: "playlist/todays-hits/pl.f4d106fed2bd41149aaacabb233eb5eb",
};
const x: EmbedTarget = { _tag: "x", statusId: "20" };
const instagram: EmbedTarget = { _tag: "instagram", kind: "reel", code: "C1a2b3c4D5e" };

describe("embed targets", () => {
  it("names one provider for every target tag", () => {
    const tags = Array.map(
      [youtubeVideo, loom, screenStudio, spotifyTrack, appleAlbum, x, instagram],
      ({ _tag }) => _tag,
    );

    expect(tags).toStrictEqual([...EMBED_PROVIDERS]);
  });

  it.each([
    [youtubeVideo, "video"],
    [loom, "video"],
    [screenStudio, "video"],
    [spotifyTrack, "audio"],
    [appleAlbum, "audio"],
    [x, "social"],
    [instagram, "social"],
  ] as const)("groups %o into the %s family", (target, family) => {
    expect(embedFamily(target)).toBe(family);
  });

  it("plays every provider in an iframe except Screen Studio", () => {
    expect(isIframeEmbed(screenStudio)).toBe(false);
    expect(
      Array.every([youtubeVideo, loom, spotifyAlbum, appleAlbum, x, instagram], isIframeEmbed),
    ).toBe(true);
  });

  it.each([
    [spotifyTrack, 152],
    [spotifyEpisode, 152],
    [spotifyAlbum, 352],
    [spotifyArtist, 352],
    [appleSong, 175],
    [appleAlbumTrack, 175],
    [appleAlbum, 450],
    [applePlaylist, 450],
    [youtubeVideo, null],
    [loom, null],
    [screenStudio, null],
    [x, null],
    [instagram, null],
  ] as const)("fixes the height of %o at %s", (target, height) => {
    expect(embedFixedHeight(target)).toBe(height);
  });

  it.each([
    [youtubeVideo, 16 / 9],
    [youtubeShort, 9 / 16],
    [loom, null],
    [screenStudio, null],
    [spotifyTrack, null],
    [x, null],
  ] as const)("gives %o the aspect ratio %s", (target, ratio) => {
    expect(embedAspectRatio(target)).toBe(ratio);
  });

  it("decodes a valid target and rejects a mismatched or malformed one", () => {
    const decode = Schema.decodeUnknownOption(EmbedTargetSchema);

    expect(decode(appleSong)).toStrictEqual(Option.some(appleSong));
    expect(Option.isNone(decode({ ...appleAlbum, kind: "song" }))).toBe(true);
    expect(Option.isNone(decode({ ...loom, id: "0281766FA2D04BB788EAF19E65135184" }))).toBe(true);
    expect(Option.isNone(decode({ ...x, statusId: "20a" }))).toBe(true);
    expect(Option.isNone(decode({ _tag: "vimeo", id: "1" }))).toBe(true);
  });
});
