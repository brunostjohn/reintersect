import type { WebReferenceDetails } from "@reintersect/effect/schema";
import { WEB_DETAILS_HERO } from "#svelte/nodes/externalReference/connectorRecordFixtures.ts";

interface EmbedFixtureOptions {
  readonly id: string;
  readonly url: string;
  readonly title: string;
  readonly host: string;
  readonly image?: WebReferenceDetails["image"];
}

const embedDetails = ({ id, url, title, host, image = null }: EmbedFixtureOptions) =>
  ({
    ...WEB_DETAILS_HERO,
    identifier: url,
    url,
    title,
    description: null,
    webPageId: `web_page_${id}`,
    host,
    siteName: null,
    ogType: null,
    publishedAt: null,
    author: null,
    canonicalUrl: url,
    finalUrl: url,
    image,
    favicon: null,
  }) satisfies WebReferenceDetails;

export const EMBED_YOUTUBE = embedDetails({
  id: "youtube",
  url: "https://www.youtube.com/watch?v=aqz-KE-bpKQ",
  title: "Big Buck Bunny 60fps 4K - Official Blender Foundation Short Film",
  host: "www.youtube.com",
  image: { key: "links/images/youtube-bunny", width: 1280, height: 720 },
});

export const EMBED_YOUTUBE_SHORT = embedDetails({
  id: "youtube_short",
  url: "https://www.youtube.com/shorts/aqz-KE-bpKQ",
  title: "Big Buck Bunny, cut for a phone",
  host: "www.youtube.com",
});

export const EMBED_LOOM = embedDetails({
  id: "loom",
  url: "https://www.loom.com/share/0281766fa2d04bb788eaf19e65135184",
  title: "Check out loom.com",
  host: "www.loom.com",
  image: { key: "links/images/loom", width: 1280, height: 960 },
});

export const EMBED_LOOM_WITHOUT_IMAGE = embedDetails({
  id: "loom_without_image",
  url: "https://www.loom.com/share/00000000000000000000000000000000",
  title: "Quarterly roadmap walkthrough",
  host: "www.loom.com",
});

export const EMBED_SCREEN_STUDIO = embedDetails({
  id: "screen_studio",
  url: "https://screen.studio/share/ZwyKdN4t",
  title: "Onboarding flow walkthrough",
  host: "screen.studio",
  image: { key: "links/images/screen-studio", width: 1920, height: 1080 },
});

export const EMBED_SPOTIFY_TRACK = embedDetails({
  id: "spotify_track",
  url: "https://open.spotify.com/track/69kOkLUCkxIZYexIgSG8rq",
  title: "Get Lucky (feat. Pharrell Williams and Nile Rodgers)",
  host: "open.spotify.com",
});

export const EMBED_SPOTIFY_ALBUM = embedDetails({
  id: "spotify_album",
  url: "https://open.spotify.com/album/4m2880jivSbbyEGAKfITCa",
  title: "Random Access Memories",
  host: "open.spotify.com",
});

export const EMBED_APPLE_MUSIC_SONG = embedDetails({
  id: "apple_music_song",
  url: "https://music.apple.com/us/album/random-access-memories/617154241?i=617154366",
  title: "Get Lucky",
  host: "music.apple.com",
});

export const EMBED_APPLE_MUSIC_ALBUM = embedDetails({
  id: "apple_music_album",
  url: "https://music.apple.com/us/album/random-access-memories/617154241",
  title: "Random Access Memories",
  host: "music.apple.com",
});

export const EMBED_X_POST = embedDetails({
  id: "x_post",
  url: "https://x.com/jack/status/20",
  title: "just setting up my twttr",
  host: "x.com",
});

export const EMBED_X_MISSING = embedDetails({
  id: "x_missing",
  url: "https://x.com/reintersect/status/1",
  title: "A post that never rendered",
  host: "x.com",
});

export const EMBED_INSTAGRAM_POST = embedDetails({
  id: "instagram_post",
  url: "https://www.instagram.com/p/BsOGulcndj-/",
  title: "world_record_egg on Instagram",
  host: "www.instagram.com",
});
