<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import StaticVideo from "./StaticVideo.svelte";

  const { Story } = defineMeta({
    title: "Tiptap/Static Video",
    component: StaticVideo,
  });

  const LANDSCAPE_POSTER =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='320' height='180' viewBox='0 0 320 180'%3E%3Crect width='320' height='180' fill='%2327272a'/%3E%3Cpath d='m0 140 70-60 50 40 60-75 140 95H0Z' fill='%2352525b'/%3E%3C/svg%3E";
  const PORTRAIT_POSTER =
    "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='320' viewBox='0 0 180 320'%3E%3Crect width='180' height='320' fill='%2327272a'/%3E%3Ccircle cx='90' cy='120' r='48' fill='%2352525b'/%3E%3Cpath d='M20 320c0-70 30-120 70-120s70 50 70 120Z' fill='%2352525b'/%3E%3C/svg%3E";
  const MISSING_POSTER = "https://example.invalid/poster.webp";

  const BASE = {
    id: "upload-story",
    title: "Onboarding walkthrough.mp4",
    size: 48_000_000,
    type: "video/mp4",
    durationMs: 65_000,
    aspectRatio: "16:9",
  };
</script>

<Story name="With poster" args={{ ...BASE, posterSources: [LANDSCAPE_POSTER] }} />

<Story
  name="Poster failed, falls back"
  args={{ ...BASE, posterSources: [MISSING_POSTER, LANDSCAPE_POSTER] }}
/>

<Story name="No poster" args={{ ...BASE, posterSources: [MISSING_POSTER, MISSING_POSTER] }} />

<Story
  name="Unknown duration"
  args={{ ...BASE, durationMs: null, posterSources: [LANDSCAPE_POSTER] }}
/>

<Story
  name="Portrait"
  args={{
    ...BASE,
    title: "Standup from the train.mov",
    type: "video/quicktime",
    durationMs: 3_725_000,
    aspectRatio: "9:16",
    posterSources: [PORTRAIT_POSTER],
  }}
/>

<Story
  name="Long title"
  args={{
    ...BASE,
    title: "Quarterly planning review with the whole product and design group, part two.mp4",
    posterSources: [LANDSCAPE_POSTER],
  }}
/>

<Story name="Live poster ladder" args={BASE} />

<Story name="Poster variant at feed height">
  <div style:--video-max-h="140px">
    <StaticVideo {...BASE} posterSources={[LANDSCAPE_POSTER]} variant="poster" />
  </div>
</Story>
