<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import { upgradeKeepsGeometry } from "#svelte/nodes/blockUi/frame/storyUpgrade.ts";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import {
    DEPLOY_ACTIONS,
    ROW_ACCESSORIES,
    TOGGLE_SECTION,
    ZONE_ROLES,
  } from "#svelte/nodes/blockUi/interactive/stories/storyActionTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Interactive/Button",
    component: BlockUiInteractiveStoryHarness,
  });

  const clickButton =
    (name: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      await userEvent.click(within(canvasElement).getByRole("button", { name }));
    };

  const openPromoteConfirm = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await clickButton("Promote")({ canvasElement });
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Promote web v2.4.0 to production?",
    });
    await waitFor(() => expect(dialog).toBeVisible());

    return dialog;
  };

  const confirmPromote = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await openPromoteConfirm({ canvasElement });
  };

  const copyDeployId = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await clickButton("Copy deploy id")({ canvasElement });
    await expect(
      await within(canvasElement).findByText(m.common_status_copied()),
    ).toBeInTheDocument();
  };

  const promoteFails = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const dialog = await openPromoteConfirm({ canvasElement });

    await userEvent.click(within(dialog).getByRole("button", { name: "Promote" }));
    await expect(
      await within(canvasElement).findByText("That didn't go through. Try again.", undefined, {
        timeout: 3000,
      }),
    ).toBeVisible();
  };
</script>

<Story name="Interactive" args={{ tree: DEPLOY_ACTIONS }} />
<Story name="Roles in one zone" args={{ tree: ZONE_ROLES }} />
<Story name="Confirm repeats the label" args={{ tree: DEPLOY_ACTIONS }} play={confirmPromote} />
<Story name="Copy shows a check" args={{ tree: DEPLOY_ACTIONS }} play={copyDeployId} />
<Story
  name="Dispatch failed"
  args={{ tree: DEPLOY_ACTIONS, dispatch: "failed" }}
  play={promoteFails}
/>
<Story name="Row accessories" args={{ tree: ROW_ACCESSORIES }} />
<Story name="Row accessories, narrow" args={{ tree: ROW_ACCESSORIES, width: "tiny" }} />
<Story name="Row accessories, cannot act" args={{ tree: ROW_ACCESSORIES, mode: "cannot-act" }} />
<Story name="Toggle section" args={{ tree: TOGGLE_SECTION }} play={clickButton("Settings")} />
<Story name="Reply thread surface" args={{ tree: ZONE_ROLES, surface: "thread" }} />
<Story name="Static row" args={{ tree: DEPLOY_ACTIONS, live: false }} play={upgradeKeepsGeometry} />
<Story
  name="Row accessories, static row"
  args={{ tree: ROW_ACCESSORIES, live: false }}
  play={upgradeKeepsGeometry}
/>
