<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatPlaygroundScene from "./ChatPlaygroundScene.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Flows/Circle live",
    component: ChatPlaygroundScene,
    parameters: { layout: "fullscreen" },
    args: { theme: "dark" },
  });

  const END = Number.MAX_SAFE_INTEGER;
</script>

<Story name="Start" args={{ atMs: 0 }} />

<Story name="Mid-tangle" args={{ atMs: 60_000 }} />

<Story name="Mid-tangle, light" args={{ atMs: 60_000, theme: "light" }} />

<Story name="With mistakes" args={{ atMs: 80_000, gold: true }} />

<Story name="Mistakes off" args={{ atMs: 80_000, gold: true, mistakes: false }} />

<Story name="Waiting on you" args={{ atMs: 50_000, viewer: "theo", focus: "post-invite-spam" }} />

<Story name="Agreed moment" args={{ atMs: 440_000, viewer: "theo" }} />

<Story name="End" args={{ atMs: END }} />

<Story name="Acks and turn-taking, end" args={{ scriptId: "acks-and-turn-taking", atMs: END }} />

<Story name="Run to done, end" args={{ scriptId: "run-to-done", atMs: END }} />

<Story
  name="G3 machine moments"
  args={{ scriptId: "stuck-agreed", atMs: 259_935_000, viewer: "theo", readAtMs: 3_600_000 }}
/>

<Story
  name="G3 reopened decision"
  args={{ scriptId: "reopened-decision", atMs: 173_705_000, viewer: "theo", readAtMs: 170_000_000 }}
/>

<Story
  name="G3 same topic in two circles"
  args={{ scriptId: "same-topic-two-circles", atMs: 3_805_000, viewer: "theo", readAtMs: 1_800_000 }}
/>
