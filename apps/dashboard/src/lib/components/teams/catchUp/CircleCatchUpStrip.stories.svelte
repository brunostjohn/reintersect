<script module lang="ts">
  import { deterministicUlid } from "@reintersect/database/ulid";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import CircleCatchUpPlayground from "./CircleCatchUpPlayground.svelte";
  import CircleCatchUpStrip from "./CircleCatchUpStrip.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Circles/Catch up",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";

  const CIRCLE = {
    circleId: "team-story",
    circleSlug: "design-systems",
    lastLookActivityId: deterministicUlid(Date.UTC(2026, 6, 1), "last-look"),
  };

  const FIRST_VISIT = { ...CIRCLE, lastLookActivityId: null };

  const DISMISSED_CIRCLE = { ...CIRCLE, circleId: "team-story-dismissed" };

  const THREE_LINES = [
    {
      kind: "decision" as const,
      text: "Ship the settings rewrite before the mobile shell",
      postId: "post-settings-rewrite",
    },
    {
      kind: "work_state" as const,
      text: "Fabia owns the launch notes while Austin is out",
    },
    {
      kind: "commitment" as const,
      text: "Bruno posts the motion review before Friday",
      postId: "post-motion-review",
    },
  ];

  const FROM_A_CALL = [
    {
      kind: "decision" as const,
      text: "Ship the onboarding checklist behind a flag",
      postId: "post-partner-launch",
      call: {
        id: "call-partner-sync",
        title: "Partner sync",
        conversationTitle: "Partner launch",
        segmentSeq: 18,
        segmentStartMs: 754_000,
      },
    },
    {
      kind: "work_state" as const,
      text: "Fabia owns the launch notes while Austin is out",
    },
    {
      kind: "commitment" as const,
      text: "Bruno sends the partner brief by tomorrow",
      postId: "post-partner-launch",
      call: {
        id: "call-partner-sync",
        title: null,
        conversationTitle: "Partner launch",
        segmentSeq: 21,
        segmentStartMs: 812_000,
      },
    },
  ];

  const ONE_DECISION = [
    {
      kind: "decision" as const,
      text: "Keep every new surface reviewable in Storybook before it reaches the app",
      postId: "post-storybook-first",
    },
  ];

  const SETTLED = [
    {
      kind: "decision" as const,
      text: "Keep every new surface reviewable in Storybook before it reaches the app",
      postId: "post-storybook-first",
      salience: "core" as const,
    },
    {
      kind: "profile" as const,
      text: "Fabia reviews anything that changes motion",
      salience: "core" as const,
    },
    {
      kind: "commitment" as const,
      text: "The circle clears open decisions every Monday",
      postId: "post-monday-review",
      salience: "core" as const,
    },
  ];
</script>

<Story name="Loading, nothing shown yet">
  <CircleCatchUpPlayground memories="loading">
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="Failed to load">
  <CircleCatchUpPlayground memories="error">
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="Nothing new">
  <CircleCatchUpPlayground memories={[]}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="Three lines">
  <CircleCatchUpPlayground memories={THREE_LINES}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="From a call">
  <CircleCatchUpPlayground memories={FROM_A_CALL}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="One decision only">
  <CircleCatchUpPlayground memories={ONE_DECISION}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="First visit">
  <CircleCatchUpPlayground memories={SETTLED}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...FIRST_VISIT} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="Dismissed">
  <CircleCatchUpPlayground memories={THREE_LINES} dismissedCircleId={DISMISSED_CIRCLE.circleId}>
    <div class={FRAME}>
      <CircleCatchUpStrip {...DISMISSED_CIRCLE} />
    </div>
  </CircleCatchUpPlayground>
</Story>

<Story name="First visit, loading, nothing shown yet">
  <CircleCatchUpPlayground memories="loading">
    <div class={FRAME}>
      <CircleCatchUpStrip {...FIRST_VISIT} />
    </div>
  </CircleCatchUpPlayground>
</Story>
