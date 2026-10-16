<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ConsentStoryFrame from "./ConsentStoryFrame.svelte";
  import { ACME, LAUNCHPAD_RECONSENT, NO_ACCESS, WORKSPACES } from "./consentFixtures";
  import ReconsentScreen from "./ReconsentScreen.svelte";

  const onapprove = fn();
  const ondecline = fn();
  const onswitchworkspace = fn();
  const onretry = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Review new access",
    component: ReconsentScreen,
    render: template,
    parameters: { layout: "fullscreen" },
    args: {
      view: { _tag: "loading" },
      workspace: ACME,
      workspaces: [ACME],
      onapprove,
      ondecline,
      onswitchworkspace,
      onretry,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof ReconsentScreen>)}
  <ConsentStoryFrame>
    <ReconsentScreen {...args} />
  </ConsentStoryFrame>
{/snippet}

<Story name="Loading" />

<Story
  name="Load failed"
  args={{ view: { _tag: "failed" } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onretry.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(onretry).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Diff with new settings"
  args={{ view: { _tag: "ready", request: LAUNCHPAD_RECONSENT } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    const added = within(canvas.getByRole("region", { name: "New in version 8" }));
    await expect(added.getByText("Update decisions")).toBeVisible();
    await expect(
      within(added.getByRole("region", { name: "Block actions" })).getByText("Rollback"),
    ).toBeVisible();
    await expect(canvas.queryByLabelText("Vercel team")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Approve new access" }));
    await expect(onapprove).not.toHaveBeenCalled();
    await expect(canvas.getByLabelText("GitHub organisation")).toHaveFocus();
    await userEvent.type(canvas.getByLabelText("GitHub organisation"), "northwind");
    await userEvent.click(canvas.getByRole("button", { name: "Approve new access" }));
    await expect(onapprove).toHaveBeenCalledWith({ githubOrg: "northwind" });
  }}
/>

<Story
  name="Diff without new settings"
  args={{
    view: {
      _tag: "ready",
      request: { ...LAUNCHPAD_RECONSENT, installConfig: null, configuredKeys: [] },
    },
    workspaces: WORKSPACES,
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    await userEvent.click(canvas.getByRole("button", { name: "Approve new access" }));
    await expect(onapprove).toHaveBeenCalledWith(undefined);
  }}
/>

<Story
  name="Nothing new"
  args={{
    view: {
      _tag: "ready",
      request: { ...LAUNCHPAD_RECONSENT, added: NO_ACCESS, installConfig: null },
    },
  }}
/>

<Story
  name="Config error from the server"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_RECONSENT },
    serverIssues: [{ key: "githubOrg", problem: "type" }],
  }}
/>

<Story
  name="Approving"
  args={{ view: { _tag: "ready", request: LAUNCHPAD_RECONSENT }, approving: true }}
/>

<Story
  name="Member can't approve"
  args={{
    view: { _tag: "ready", request: { ...LAUNCHPAD_RECONSENT, canApprove: false } },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Only owners and admins of Acme can approve new access."),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Approve new access" })).toBeNull();
  }}
/>

<Story name="Install not found" args={{ view: { _tag: "notFound" }, workspaces: WORKSPACES }} />

<Story name="Already up to date" args={{ view: { _tag: "upToDate" } }} />

<Story name="Suspended install" args={{ view: { _tag: "notInstallable", reason: "suspended" } }} />

<Story name="Apps unavailable" args={{ view: { _tag: "unavailable" } }} />
