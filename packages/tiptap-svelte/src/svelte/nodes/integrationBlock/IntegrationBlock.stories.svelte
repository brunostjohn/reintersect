<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { dispatchFailureText } from "@reintersect/tiptap/isomorphic/blockUiView";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import IntegrationBlockStoryHarness from "#svelte/nodes/integrationBlock/stories/IntegrationBlockStoryHarness.svelte";
  import {
    CHECKLIST_ATTRS,
    CHECKLIST_SLOTS,
    CHECKLIST_TREE,
    SHIPPED_TREE,
    STORY_APP,
  } from "#svelte/nodes/integrationBlock/stories/storyBlocks.ts";

  const PEER_SNAPSHOT = { ...STORY_APP, workspace: "Rocicorp" };

  const { Story } = defineMeta({
    title: "Tiptap/Integration block/Node view",
    component: IntegrationBlockStoryHarness,
  });

  const reopen = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Reopen" }));
    await expect(canvas.queryByText("Closed")).toBeNull();
  };

  const staysAttributedAndStatic = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);
    const notice = canvas.getByText(
      m.integration_blocks_frame_app_uninstalled({ app: STORY_APP.name }),
    );

    await expect(
      canvas.getByText(m.integration_blocks_frame_attribution({ app: STORY_APP.name })),
    ).toBeVisible();
    await expect(notice).toBeVisible();
    await expect(notice.closest("[data-type='uiBlock'] > footer")).not.toBeNull();
    await expect(canvas.queryByRole("button", { name: "Roll back" })).toBeNull();
    await expect(canvas.queryByRole("button", { name: "Reopen" })).toBeNull();
  };

  const rollBackAfterUninstall = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByRole("button", { name: "Roll back" }));
    await expect(await canvas.findByText(dispatchFailureText("uninstalled"))).toBeVisible();
  };
</script>

<Story name="Interactive" />
<Story name="Interactive in a thread" args={{ surface: "thread" }} />
<Story name="Static on a share page" args={{ host: "static" }} />
<Story name="Cannot act while editing" args={{ host: "editing" }} />
<Story
  name="Closed, reopenable"
  args={{ tree: SHIPPED_TREE, final: true, reopenable: true, canReopen: true }}
  play={reopen}
/>
<Story
  name="Closed, someone else may reopen"
  args={{ tree: SHIPPED_TREE, final: true, reopenable: true, canReopen: false }}
/>
<Story name="Closed for good" args={{ tree: SHIPPED_TREE, final: true, reopenable: false }} />
<Story name="Pending" args={{ row: "loading" }} />
<Story name="Load error" args={{ row: "error" }} />
<Story name="Missing row" args={{ row: "missing" }} />
<Story name="No block data on the host" args={{ adapters: false }} />
<Story
  name="Audience slots visible"
  args={{ attrs: CHECKLIST_ATTRS, tree: CHECKLIST_TREE, slots: CHECKLIST_SLOTS }}
/>
<Story
  name="Audience slots hidden"
  args={{ attrs: CHECKLIST_ATTRS, tree: CHECKLIST_TREE, slots: [] }}
/>
<Story name="Narrow" args={{ width: "narrow" }} />
<Story name="From a developer's test install" args={{ developer: "member_ada" }} />
<Story
  name="From a developer's test install, seen by its developer"
  args={{ developer: "viewer" }}
/>
<Story
  name="Snapshot from another workspace"
  args={{ mirror: PEER_SNAPSHOT }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByText("via Acme Deploys · Rocicorp")).toBeVisible();
    await expect(canvas.queryByText("Roll back")).toBeNull();
  }}
/>
<Story
  name="Uninstalled app in a chat"
  args={{ surface: "thread", inactive: "uninstalled" }}
  play={staysAttributedAndStatic}
/>
<Story
  name="Uninstalled app after the block closed"
  args={{
    surface: "thread",
    tree: SHIPPED_TREE,
    final: true,
    reopenable: true,
    canReopen: true,
    inactive: "uninstalled",
  }}
  play={staysAttributedAndStatic}
/>
<Story name="Retired app" args={{ surface: "thread", inactive: "retired" }} />
<Story name="Retired app, narrow" args={{ inactive: "retired", width: "narrow" }} />
<Story
  name="Action after the app was uninstalled"
  args={{ surface: "thread", dispatchFailure: "uninstalled" }}
  play={rollBackAfterUninstall}
/>
<Story
  name="Closed snapshot from another workspace"
  args={{ mirror: PEER_SNAPSHOT, tree: SHIPPED_TREE, final: true, reopenable: true, canReopen: true }}
/>
