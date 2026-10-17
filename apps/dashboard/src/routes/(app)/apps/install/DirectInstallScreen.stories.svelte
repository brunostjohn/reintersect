<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ConsentStoryFrame from "./ConsentStoryFrame.svelte";
  import { ACME, LAUNCHPAD_DIRECT_REQUEST, WORKSPACES } from "./consentFixtures";
  import DirectInstallScreen from "./DirectInstallScreen.svelte";

  const onapprove = fn();
  const ondecline = fn();
  const onkindchange = fn();
  const onswitchworkspace = fn();
  const onretry = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Direct install consent",
    component: DirectInstallScreen,
    render: template,
    parameters: { layout: "fullscreen" },
    args: {
      view: { _tag: "loading" },
      workspace: ACME,
      workspaces: [ACME],
      backLabel: "Back to Launchpad",
      onapprove,
      ondecline,
      onkindchange,
      onswitchworkspace,
      onretry,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof DirectInstallScreen>)}
  <ConsentStoryFrame>
    <DirectInstallScreen {...args} />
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

<Story name="App not found" args={{ view: { _tag: "notFound" } }} />

<Story
  name="Workspace install"
  args={{ view: { _tag: "ready", request: LAUNCHPAD_DIRECT_REQUEST } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    ondecline.mockClear();
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Install Launchpad in Acme" }),
    ).toBeVisible();
    await expect(canvas.queryByText(/you'll go back to/)).toBeNull();
    await userEvent.type(canvas.getByLabelText("Vercel team"), "northwind");
    await userEvent.type(canvas.getByLabelText("Webhook secret"), "whsec_story");
    await userEvent.click(canvas.getByRole("button", { name: "Install Launchpad" }));
    await expect(onapprove).toHaveBeenCalledOnce();
    await userEvent.click(canvas.getByRole("button", { name: "Cancel" }));
    await expect(ondecline).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Workspace picker"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_DIRECT_REQUEST },
    workspaces: WORKSPACES,
  }}
/>

<Story
  name="Member can't approve"
  args={{
    view: {
      _tag: "ready",
      request: { ...LAUNCHPAD_DIRECT_REQUEST, canApprove: false, devInstallAvailable: false },
    },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    ondecline.mockClear();
    await expect(
      canvas.getByText(
        "Only owners and admins of Acme can install apps. Send one of them a link to this page.",
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Back to Launchpad" }));
    await expect(ondecline).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Already installed"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...LAUNCHPAD_DIRECT_REQUEST,
        existing: { installId: "install_launchpad", status: "active", versionNumber: 6 },
      },
    },
  }}
/>

<Story
  name="Installing"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_DIRECT_REQUEST },
    pending: "approve",
  }}
/>

<Story
  name="Nothing published"
  args={{ view: { _tag: "notInstallable", reason: "unpublished" }, workspaces: WORKSPACES }}
/>

<Story name="Apps unavailable" args={{ view: { _tag: "unavailable" }, workspaces: WORKSPACES }} />
