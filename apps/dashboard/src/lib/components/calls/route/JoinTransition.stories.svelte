<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import JoinTransition from "./JoinTransition.svelte";
  import JoinTransitionPlayground from "./JoinTransitionPlayground.svelte";

  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Join transition",
    component: JoinTransition,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Join"><JoinTransitionPlayground /></Story>

<Story asChild name="Mid-flight"><JoinTransitionPlayground autoJoinMs={0} pauseAtMs={160} /></Story>

<Story asChild name="Late tracks"><JoinTransitionPlayground lateTracks /></Story>

<Story asChild name="Slow connect"><JoinTransitionPlayground connectMs={4000} /></Story>

<Story asChild name="Failed connect"><JoinTransitionPlayground fails autoJoinMs={400} /></Story>

<Story asChild name="Join failed"><JoinTransitionPlayground fails joinFailed /></Story>

<Story asChild name="Guest lobby auto-join">
  <JoinTransitionPlayground guest autoJoinMs={2500} />
</Story>

<Story asChild name="Guest failed connect">
  <JoinTransitionPlayground guest fails autoJoinMs={400} />
</Story>

<Story asChild name="Guest joining">
  <JoinTransitionPlayground guest autoJoinMs={400} connectMs={600_000} />
</Story>

<Story asChild name="Guest joining light">
  <JoinTransitionPlayground guest light autoJoinMs={400} connectMs={600_000} />
</Story>

<Story asChild name="Phone" globals={PHONE}><JoinTransitionPlayground /></Story>

<Story asChild name="Phone mid-flight" globals={PHONE}>
  <JoinTransitionPlayground autoJoinMs={0} pauseAtMs={160} />
</Story>

<Story asChild name="Phone failed connect" globals={PHONE}>
  <JoinTransitionPlayground fails autoJoinMs={400} />
</Story>

<Story asChild name="Phone guest failed connect" globals={PHONE}>
  <JoinTransitionPlayground guest fails autoJoinMs={400} />
</Story>

<Story asChild name="Phone guest joining" globals={PHONE}>
  <JoinTransitionPlayground guest autoJoinMs={400} connectMs={600_000} />
</Story>

<Story asChild name="Phone guest joining light" globals={PHONE}>
  <JoinTransitionPlayground guest light autoJoinMs={400} connectMs={600_000} />
</Story>

<Story asChild name="Phone guest lobby auto-join" globals={PHONE}>
  <JoinTransitionPlayground guest autoJoinMs={2500} />
</Story>
