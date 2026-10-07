<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import AssistantMessageActionsPlayground from "./AssistantMessageActionsPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Agents/Assistant message actions",
    component: AssistantMessageActionsPlayground,
    parameters: { layout: "fullscreen" },
  });

  const fork = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Branch into new chat" }),
    );
  };
</script>

<Story name="Ready" />

<Story
  name="Branch created"
  play={async ({ canvasElement }) => {
    await fork({ canvasElement });
    await waitFor(() =>
      expect(within(canvasElement).getByRole("button", { name: "Branch created" })).toBeDisabled(),
    );
  }}
/>

<Story name="Loading reply" args={{ scenario: "loading" }} />

<Story name="Empty reply" args={{ scenario: "empty" }} />

<Story
  name="Pending"
  args={{ scenario: "pending" }}
  play={async ({ canvasElement }) => {
    await fork({ canvasElement });
    await expect(within(canvasElement).getByRole("button", { name: "Branch into new chat" })).toBeDisabled();
  }}
/>

<Story
  name="Failed, ready to retry"
  args={{ scenario: "failed" }}
  play={async ({ canvasElement }) => {
    await fork({ canvasElement });
    await waitFor(() =>
      expect(within(canvasElement).getByRole("button", { name: "Branch into new chat" })).toBeEnabled(),
    );
  }}
/>

<Story
  name="Hidden for harness conversations"
  args={{ scenario: "hidden" }}
  play={async ({ canvasElement }) => {
    await expect(
      within(canvasElement).queryByRole("button", { name: "Branch into new chat" }),
    ).toBeNull();
  }}
/>
