<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ConsentStoryFrame from "./ConsentStoryFrame.svelte";
  import {
    ACME,
    CONFIG_ISSUES,
    GLOBEX,
    LAUNCHPAD_REQUEST,
    NO_ACCESS,
    WORKSPACES,
  } from "./consentFixtures";
  import InstallConsentScreen from "./InstallConsentScreen.svelte";

  const onapprove = fn();
  const ondecline = fn();
  const onkindchange = fn();
  const onswitchworkspace = fn();
  const onretry = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Install consent",
    component: InstallConsentScreen,
    render: template,
    parameters: { layout: "fullscreen" },
    args: {
      view: { _tag: "loading" },
      workspace: ACME,
      workspaces: [ACME],
      onapprove,
      ondecline,
      onkindchange,
      onswitchworkspace,
      onretry,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof InstallConsentScreen>)}
  <ConsentStoryFrame>
    <InstallConsentScreen {...args} />
  </ConsentStoryFrame>
{/snippet}

<Story name="Loading" />

<Story
  name="Load failed"
  args={{ view: { _tag: "failed" } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onretry.mockClear();
    await expect(canvas.getByRole("alert")).toHaveTextContent("Couldn't load this install request");
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(onretry).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Invalid link"
  args={{
    view: { _tag: "invalid", problem: "redirect-uri-mismatch" },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByRole("heading", { name: "This install link doesn't work" }),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Go back to/ })).toBeNull();
  }}
/>

<Story
  name="Invalid link with missing details"
  args={{
    view: { _tag: "invalid", problem: "incomplete" },
  }}
/>

<Story
  name="Workspace install"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    await expect(
      canvas.getByRole("heading", { level: 1, name: "Install Launchpad in Acme" }),
    ).toBeVisible();
    await expect(canvas.getByText("Destructive")).toBeVisible();
    await expect(canvas.getByText("Not verified")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Install Launchpad" }));
    await expect(onapprove).not.toHaveBeenCalled();
    await expect(canvas.getByLabelText("Vercel team")).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByLabelText("Vercel team")).toHaveFocus();
    await userEvent.type(canvas.getByLabelText("Vercel team"), "northwind");
    await userEvent.type(canvas.getByLabelText("Webhook secret"), "whsec_story");
    await userEvent.click(canvas.getByRole("button", { name: "Install Launchpad" }));
    await expect(onapprove).toHaveBeenCalledWith({
      team: "northwind",
      environment: "preview",
      maxPreviews: 5,
      notifyOnFailure: true,
      webhookSecret: "whsec_story",
    });
  }}
/>

<Story
  name="Workspace picker"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
    workspace: ACME,
    workspaces: WORKSPACES,
  }}
/>

<Story
  name="Switching workspace"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
    workspace: ACME,
    workspaces: WORKSPACES,
    switchingWorkspace: true,
  }}
/>

<Story
  name="Development install offered"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...LAUNCHPAD_REQUEST,
        devInstallAvailable: true,
        app: { ...LAUNCHPAD_REQUEST.app, sameWorkspace: true, publisherName: ACME.name },
      },
    },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onkindchange.mockClear();
    await userEvent.click(canvas.getByRole("radio", { name: /Just me/ }));
    await expect(onkindchange).toHaveBeenCalledWith("dev");
  }}
/>

<Story
  name="Development install"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...LAUNCHPAD_REQUEST,
        kind: "dev",
        devInstallAvailable: true,
        installConfig: null,
        app: { ...LAUNCHPAD_REQUEST.app, sameWorkspace: true, publisherName: ACME.name },
      },
    },
  }}
/>

<Story
  name="Member can't approve"
  args={{
    view: { _tag: "ready", request: { ...LAUNCHPAD_REQUEST, canApprove: false } },
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    ondecline.mockClear();
    await expect(canvas.getByText("Ask an admin to install Launchpad")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Install Launchpad" })).toBeNull();
    await expect(canvas.queryByLabelText("Vercel team")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Go back to https://launchpad.dev" }),
    );
    await expect(ondecline).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Already installed"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...LAUNCHPAD_REQUEST,
        existing: { installId: "install_launchpad", status: "active", versionNumber: 6 },
      },
    },
  }}
/>

<Story
  name="Waiting for reconsent"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...LAUNCHPAD_REQUEST,
        existing: {
          installId: "install_launchpad",
          status: "awaitingReconsent",
          versionNumber: 6,
        },
      },
    },
  }}
/>

<Story
  name="Config errors from the server"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
    serverIssues: CONFIG_ISSUES,
  }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Vercel team")).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByText("Enter a whole number.")).toBeVisible();
    await expect(canvas.getByRole("alert")).toHaveTextContent(
      "These settings are too long. Shorten some values and try again.",
    );
  }}
/>

<Story
  name="Nothing requested"
  args={{
    view: {
      _tag: "ready",
      request: { ...LAUNCHPAD_REQUEST, access: NO_ACCESS, installConfig: null },
    },
    workspace: GLOBEX,
    workspaces: [GLOBEX],
  }}
/>

<Story
  name="Installing"
  args={{
    view: { _tag: "ready", request: LAUNCHPAD_REQUEST },
    pending: "approve",
  }}
/>

<Story
  name="Not installable here"
  args={{
    view: { _tag: "notInstallable", reason: "private", origin: "https://launchpad.dev" },
    workspace: ACME,
    workspaces: WORKSPACES,
  }}
/>

<Story name="Apps unavailable" args={{ view: { _tag: "unavailable" }, workspaces: WORKSPACES }} />

<Story
  name="Returning to the app"
  args={{
    view: { _tag: "leaving", origin: "https://launchpad.dev" },
  }}
/>
