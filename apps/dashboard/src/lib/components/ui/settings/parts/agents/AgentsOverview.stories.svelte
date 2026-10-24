<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AgentsOverview from "./AgentsOverview.svelte";
  import AgentsOverviewStoryProvider from "./AgentsOverviewStoryProvider.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Agents overview",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const showsThePoolNote = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await expect(
      await canvas.findByText(m.settings_agents_circle_agent_model_pool_note()),
    ).toBeVisible();
    await expect(canvasElement.querySelector('a[href^="/settings/agents/notepad"]')).toBeNull();
  };

  const hidesThePoolNote = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);

    await canvas.findByRole("radio", {
      name: (name) => name.includes(m.settings_agents_circle_agent_model_default_title()),
    });
    await expect(canvas.queryByTestId("circle-agent-model-note")).toBeNull();
  };
</script>

<Story name="Populated" play={showsThePoolNote}>
  <AgentsOverviewStoryProvider><AgentsOverview /></AgentsOverviewStoryProvider>
</Story>

<Story name="No workspace subscription" play={hidesThePoolNote}>
  <AgentsOverviewStoryProvider pool="missing"><AgentsOverview /></AgentsOverviewStoryProvider>
</Story>

<Story name="Loading">
  <AgentsOverviewStoryProvider load="loading"><AgentsOverview /></AgentsOverviewStoryProvider>
</Story>

<Story name="Phone" globals={PHONE_VIEWPORT}>
  <AgentsOverviewStoryProvider><AgentsOverview /></AgentsOverviewStoryProvider>
</Story>
