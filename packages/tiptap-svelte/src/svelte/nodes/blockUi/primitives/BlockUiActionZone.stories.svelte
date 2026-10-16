<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, waitFor, within } from "storybook/test";
  import BlockUiInteractiveStoryHarness from "#svelte/nodes/blockUi/interactive/stories/BlockUiInteractiveStoryHarness.svelte";
  import {
    ACTIONS_WITH_LINKS_ONLY,
    APPROVAL_ACTIONS,
    AUDIENCE_ZONE,
    DEPLOY_ACTIONS,
    HIDDEN_ZONE,
    LONG_LABELS,
    MAINTAINER_SLOTS,
    MENU,
    ONE_ITEM_MENU,
    ZONE_ROLES,
  } from "#svelte/nodes/blockUi/interactive/stories/storyActionTrees.ts";

  const { Story } = defineMeta({
    title: "Tiptap/Block UI/Primitives/ActionZone",
    component: BlockUiInteractiveStoryHarness,
  });

  const DARK = { darkMode: { current: "dark" } };

  const approve = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Approve" }));
  };

  const confirmRollBack = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Roll back" }));
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Roll back web v2.4.0?",
    });
    await waitFor(() =>
      expect(within(dialog).getByRole("button", { name: "Cancel" })).toHaveFocus(),
    );
  };

  const openMore = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "More" }));
  };
</script>

<Story name="Primary and secondary" args={{ tree: APPROVAL_ACTIONS }} />
<Story name="Every role" args={{ tree: ZONE_ROLES }} />
<Story name="Every role, dark" args={{ tree: ZONE_ROLES }} parameters={DARK} />
<Story name="Every role, reply thread" args={{ tree: ZONE_ROLES, surface: "thread" }} />
<Story
  name="Destructive confirm focuses Cancel"
  args={{ tree: DEPLOY_ACTIONS }}
  play={confirmRollBack}
/>
<Story name="Menu" args={{ tree: MENU }} />
<Story name="Menu open" args={{ tree: ZONE_ROLES }} play={openMore} />
<Story name="One-item menu becomes a button" args={{ tree: ONE_ITEM_MENU }} />
<Story name="Long labels wrap" args={{ tree: LONG_LABELS }} />
<Story name="Narrow stacks, primary first" args={{ tree: ZONE_ROLES, width: "tiny" }} />
<Story name="Narrow long labels" args={{ tree: LONG_LABELS, width: "tiny" }} />
<Story name="Viewer sees Open as primary" args={{ tree: AUDIENCE_ZONE }} />
<Story
  name="Maintainer sees Merge as primary"
  args={{ tree: AUDIENCE_ZONE, slots: MAINTAINER_SLOTS }}
/>
<Story name="Every button hidden renders nothing" args={{ tree: HIDDEN_ZONE }} />
<Story
  name="Approved with a notice"
  args={{ tree: APPROVAL_ACTIONS, dispatch: "notice" }}
  play={approve}
/>
<Story name="Block changed" args={{ tree: APPROVAL_ACTIONS, dispatch: "stale" }} play={approve} />
<Story
  name="Dispatch failed"
  args={{ tree: APPROVAL_ACTIONS, dispatch: "failed" }}
  play={approve}
/>
<Story name="Cannot act" args={{ tree: DEPLOY_ACTIONS, mode: "cannot-act" }} />
<Story name="Closed block" args={{ tree: DEPLOY_ACTIONS, final: true }} />
<Story name="Static keeps links and copy" args={{ tree: DEPLOY_ACTIONS, mode: "static" }} />
<Story name="Static keeps link zones" args={{ tree: ACTIONS_WITH_LINKS_ONLY, mode: "static" }} />
<Story name="Static hides action zones" args={{ tree: APPROVAL_ACTIONS, mode: "static" }} />
