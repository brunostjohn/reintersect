<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { CircleSettingsMemory } from "$lib/components/ui/settings/parts/circle";
  import AgentMemoryPage from "./AgentMemoryPage.svelte";
  import MemoryProfileCard from "./MemoryProfileCard.svelte";
  import MemoryProfilePlayground from "./MemoryProfilePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Memory",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto w-full max-w-[704px] px-4 py-10 sm:px-10";

  const PERSONAL_HEADING = "What your agents know about you";
  const PERSONAL_BLURB =
    "Drawn from your private conversations. No one else in the workspace can see it.";

  const CIRCLE_HEADING = "What your agents know about this circle";
  const CIRCLE_BLURB =
    "Drawn from this circle's conversations. Every member of the circle can see it.";

  const MODEL_SUMMARY = {
    summary: `Bruno leads the interface work and reviews everything that ships to the dashboard. He wants the code first and the reasoning after it, kept short.
This week he is rebuilding agent memory: the extraction pass, the scope profiles behind these cards, and the settings surfaces that show them.`,
    summaryKind: "model" as const,
  };

  const FALLBACK_SUMMARY = {
    summary: `- Bruno leads the interface work and reviews every dashboard change
- He wants the code first, then a short explanation
- The stack starts with pnpm stack`,
    summaryKind: "fallback" as const,
  };

  const WORKSPACE_FALLBACK = {
    summary: `- The monorepo holds the dashboard, the backend, and the workers
- Dashboard reads go through Zero
- Deploys go out from dev, never from a branch`,
    summaryKind: "fallback" as const,
  };

  const CIRCLE_SUMMARY = {
    summary: `Design systems owns the component library, the settings surfaces, and the motion work behind both.
The circle settled on shipping the settings rewrite before the mobile shell, and on keeping every new surface reviewable in Storybook before it reaches the app.`,
    summaryKind: "model" as const,
  };
</script>

<Story name="Loading">
  <MemoryProfilePlayground member="loading">
    <div class={FRAME}>
      <MemoryProfileCard memoryScope="personal" heading={PERSONAL_HEADING} blurb={PERSONAL_BLURB} />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Failed to load">
  <MemoryProfilePlayground member="error">
    <div class={FRAME}>
      <MemoryProfileCard memoryScope="personal" heading={PERSONAL_HEADING} blurb={PERSONAL_BLURB} />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Nothing yet">
  <MemoryProfilePlayground member={{ summary: "" }}>
    <div class={FRAME}>
      <MemoryProfileCard memoryScope="personal" heading={PERSONAL_HEADING} blurb={PERSONAL_BLURB} />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Written up">
  <MemoryProfilePlayground member={MODEL_SUMMARY}>
    <div class={FRAME}>
      <MemoryProfileCard memoryScope="personal" heading={PERSONAL_HEADING} blurb={PERSONAL_BLURB} />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Still a plain list">
  <MemoryProfilePlayground member={FALLBACK_SUMMARY}>
    <div class={FRAME}>
      <MemoryProfileCard memoryScope="personal" heading={PERSONAL_HEADING} blurb={PERSONAL_BLURB} />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Circle card">
  <MemoryProfilePlayground circle={CIRCLE_SUMMARY}>
    <div class={FRAME}>
      <MemoryProfileCard
        memoryScope="circle"
        teamId="team-story"
        heading={CIRCLE_HEADING}
        blurb={CIRCLE_BLURB}
      />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Settings page">
  <MemoryProfilePlayground member={MODEL_SUMMARY} workspace={WORKSPACE_FALLBACK}>
    <div class={FRAME}>
      <AgentMemoryPage />
    </div>
  </MemoryProfilePlayground>
</Story>

<Story name="Circle settings page">
  <MemoryProfilePlayground circle={CIRCLE_SUMMARY}>
    <CircleSettingsMemory slug="design-systems" />
  </MemoryProfilePlayground>
</Story>
