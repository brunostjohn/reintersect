<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, within } from "storybook/test";
  import AgentsOverviewStoryProvider from "./AgentsOverviewStoryProvider.svelte";
  import WorkspaceAgentsOverview from "./WorkspaceAgentsOverview.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace agents overview",
    parameters: { layout: "fullscreen" },
  });

  interface PlayContext {
    canvasElement: HTMLElement;
  }

  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };

  const showsThePool = async ({ canvasElement }: PlayContext) => {
    const canvas = within(canvasElement);
    const pool = await canvas.findByRole("region", { name: m.settings_agents_pool_title() });

    await expect(await within(pool).findByText("ops@acme.com")).toBeVisible();
    await expect(
      within(pool).getByRole("button", { name: m.settings_agents_pool_share() }),
    ).toBeVisible();
  };
</script>

<Story name="Populated" play={showsThePool}>
  <AgentsOverviewStoryProvider>
    <WorkspaceAgentsOverview />
  </AgentsOverviewStoryProvider>
</Story>

<Story name="Loading">
  <AgentsOverviewStoryProvider load="loading">
    <WorkspaceAgentsOverview />
  </AgentsOverviewStoryProvider>
</Story>

<Story name="Phone" globals={PHONE_VIEWPORT}>
  <AgentsOverviewStoryProvider>
    <WorkspaceAgentsOverview />
  </AgentsOverviewStoryProvider>
</Story>
