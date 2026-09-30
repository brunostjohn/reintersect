<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import EmbedStoryHarness from "./EmbedStoryHarness.svelte";
  import {
    EMBED_APPLE_MUSIC_ALBUM,
    EMBED_APPLE_MUSIC_SONG,
    EMBED_INSTAGRAM_POST,
    EMBED_LOOM,
    EMBED_LOOM_WITHOUT_IMAGE,
    EMBED_SCREEN_STUDIO,
    EMBED_SPOTIFY_ALBUM,
    EMBED_SPOTIFY_TRACK,
    EMBED_X_MISSING,
    EMBED_X_POST,
    EMBED_YOUTUBE,
    EMBED_YOUTUBE_SHORT,
  } from "./embedStoryFixtures";

  const { Story } = defineMeta({
    title: "Tiptap/References/Embeds",
    component: EmbedStoryHarness,
  });

  const LIGHT = { darkMode: { current: "light" } };

  const pressPlay = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const [first] = within(canvasElement).getAllByRole("button", { name: /^Play / });
    if (first) await userEvent.click(first);
  };
</script>

<Story name="YouTube poster" args={{ details: EMBED_YOUTUBE }} />
<Story name="YouTube poster light" args={{ details: EMBED_YOUTUBE }} parameters={LIGHT} />
<Story name="YouTube before the crawl" args={{ details: EMBED_YOUTUBE, crawled: false }} />
<Story name="YouTube playing" args={{ details: EMBED_YOUTUBE }} play={pressPlay} />
<Story name="YouTube Short poster" args={{ details: EMBED_YOUTUBE_SHORT }} />
<Story name="YouTube Short playing" args={{ details: EMBED_YOUTUBE_SHORT }} play={pressPlay} />
<Story name="Loom poster" args={{ details: EMBED_LOOM }} />
<Story name="Loom poster without image" args={{ details: EMBED_LOOM_WITHOUT_IMAGE }} />
<Story name="Loom playing" args={{ details: EMBED_LOOM }} play={pressPlay} />
<Story name="Screen Studio poster" args={{ details: EMBED_SCREEN_STUDIO }} />
<Story name="Screen Studio after play" args={{ details: EMBED_SCREEN_STUDIO }} play={pressPlay} />
<Story
  name="Screen Studio after play without crawl"
  args={{ details: EMBED_SCREEN_STUDIO, crawled: false }}
  play={pressPlay}
/>
<Story name="Spotify track" args={{ details: EMBED_SPOTIFY_TRACK }} />
<Story name="Spotify album" args={{ details: EMBED_SPOTIFY_ALBUM }} />
<Story name="Spotify track light" args={{ details: EMBED_SPOTIFY_TRACK }} parameters={LIGHT} />
<Story name="Spotify album light" args={{ details: EMBED_SPOTIFY_ALBUM }} parameters={LIGHT} />
<Story name="Apple Music song" args={{ details: EMBED_APPLE_MUSIC_SONG }} />
<Story name="Apple Music album" args={{ details: EMBED_APPLE_MUSIC_ALBUM }} />
<Story
  name="Apple Music song light"
  args={{ details: EMBED_APPLE_MUSIC_SONG }}
  parameters={LIGHT}
/>
<Story
  name="Apple Music album light"
  args={{ details: EMBED_APPLE_MUSIC_ALBUM }}
  parameters={LIGHT}
/>
<Story name="Audio loading" args={{ details: EMBED_SPOTIFY_ALBUM, variant: "static" }} />
<Story name="X post" args={{ details: EMBED_X_POST }} />
<Story name="X post light" args={{ details: EMBED_X_POST }} parameters={LIGHT} />
<Story name="Instagram post" args={{ details: EMBED_INSTAGRAM_POST }} />
<Story name="Instagram post light" args={{ details: EMBED_INSTAGRAM_POST }} parameters={LIGHT} />
<Story name="Social measuring" args={{ details: EMBED_X_POST, variant: "static" }} />
<Story name="Social fallback to card" args={{ details: EMBED_X_MISSING }} />
<Story name="Social fallback to link" args={{ details: EMBED_X_MISSING, crawled: false }} />
<Story name="Editor video" args={{ details: EMBED_YOUTUBE, editable: true }} />
<Story
  name="Editor video selected"
  args={{ details: EMBED_YOUTUBE, editable: true, selected: true }}
/>
<Story name="Editor Short" args={{ details: EMBED_YOUTUBE_SHORT, editable: true }} />
<Story name="Editor audio" args={{ details: EMBED_SPOTIFY_TRACK, editable: true }} />
<Story
  name="Editor audio light"
  args={{ details: EMBED_SPOTIFY_TRACK, editable: true }}
  parameters={LIGHT}
/>
<Story name="Editor Apple Music" args={{ details: EMBED_APPLE_MUSIC_ALBUM, editable: true }} />
<Story
  name="Editor Apple Music light"
  args={{ details: EMBED_APPLE_MUSIC_ALBUM, editable: true }}
  parameters={LIGHT}
/>
<Story name="Editor social" args={{ details: EMBED_X_POST, editable: true }} />
<Story
  name="Editor social light"
  args={{ details: EMBED_X_POST, editable: true }}
  parameters={LIGHT}
/>
<Story name="Editor Instagram" args={{ details: EMBED_INSTAGRAM_POST, editable: true }} />
<Story
  name="Editor Instagram light"
  args={{ details: EMBED_INSTAGRAM_POST, editable: true }}
  parameters={LIGHT}
/>
<Story
  name="Editor video light"
  args={{ details: EMBED_YOUTUBE, editable: true }}
  parameters={LIGHT}
/>
<Story name="Static video" args={{ details: EMBED_YOUTUBE, variant: "static" }} />
<Story name="Static Short" args={{ details: EMBED_YOUTUBE_SHORT, variant: "static" }} />
<Story name="Static Screen Studio" args={{ details: EMBED_SCREEN_STUDIO, variant: "static" }} />
<Story name="Static audio" args={{ details: EMBED_APPLE_MUSIC_SONG, variant: "static" }} />
<Story name="Static Instagram" args={{ details: EMBED_INSTAGRAM_POST, variant: "static" }} />
