<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import ConsentStoryFrame from "./ConsentStoryFrame.svelte";
  import { ACME, WORKSPACES } from "./consentFixtures";
  import PublishScreen from "./PublishScreen.svelte";
  import {
    OFFSITE_DECIDED_AT,
    OFFSITE_FIRST_PUBLISH,
    OFFSITE_MISSING_ENV,
    OFFSITE_UPDATE,
  } from "./publishFixtures";

  const onapprove = fn();
  const ondecline = fn();
  const onswitchworkspace = fn();
  const onretry = fn();

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Publish request",
    component: PublishScreen,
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

{#snippet template(args: ComponentProps<typeof PublishScreen>)}
  <ConsentStoryFrame>
    <PublishScreen {...args} />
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

<Story name="Not found" args={{ view: { _tag: "notFound" }, workspaces: WORKSPACES }} />

<Story name="Apps unavailable" args={{ view: { _tag: "unavailable" } }} />

<Story
  name="First publish with settings"
  args={{ view: { _tag: "ready", request: OFFSITE_FIRST_PUBLISH } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    await expect(
      canvas.getByRole("link", { name: "Try it in the playground" }),
    ).toHaveAttribute("href", OFFSITE_FIRST_PUBLISH.version.playgroundUrl);
    await userEvent.click(canvas.getByRole("button", { name: "Publish" }));
    await expect(onapprove).not.toHaveBeenCalled();
    await expect(canvas.getByLabelText("Team")).toHaveFocus();
    await userEvent.type(canvas.getByLabelText("Team"), "Platform");
    await userEvent.click(canvas.getByRole("button", { name: "Publish" }));
    await expect(onapprove).toHaveBeenCalledWith({ team: "Platform" });
  }}
/>

<Story
  name="Update with new and removed access"
  args={{ view: { _tag: "ready", request: OFFSITE_UPDATE } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    ondecline.mockClear();
    await expect(canvas.getByRole("region", { name: "New in version 4" })).toBeVisible();
    await expect(canvas.getByRole("region", { name: "Gone in version 4" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Decline" }));
    await expect(ondecline).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Production secret missing"
  args={{ view: { _tag: "ready", request: OFFSITE_MISSING_ENV } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(/LINEAR_API_KEY/)).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Publish" })).toBeDisabled();
  }}
/>

<Story
  name="Blocked by the server"
  args={{
    view: { _tag: "ready", request: OFFSITE_UPDATE },
    problem: {
      _tag: "blocked",
      reason: "manifest-invalid",
      message: 'Outbound host "api.reintersect.com" belongs to Reintersect',
    },
  }}
/>

<Story
  name="Workspace install paused"
  args={{ view: { _tag: "ready", request: OFFSITE_UPDATE }, problem: { _tag: "suspended" } }}
/>

<Story
  name="Settings rejected by the server"
  args={{
    view: { _tag: "ready", request: OFFSITE_FIRST_PUBLISH },
    serverIssues: [{ key: "team", problem: "type" }],
  }}
/>

<Story
  name="Publishing"
  args={{ view: { _tag: "ready", request: OFFSITE_UPDATE }, pending: "approve" }}
/>

<Story
  name="Waiting for an admin"
  args={{ view: { _tag: "ready", request: { ...OFFSITE_FIRST_PUBLISH, canDecide: false } } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(
      canvas.getByText("Waiting for an owner or admin of Acme to review it."),
    ).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Publish" })).toBeNull();
  }}
/>

<Story
  name="Published"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...OFFSITE_UPDATE,
        status: "approved",
        canDecide: false,
        decision: {
          by: { memberId: "member_austin", name: "Austin Park" },
          at: OFFSITE_DECIDED_AT,
          publishedVersionNumber: 5,
        },
      },
    },
  }}
/>

<Story
  name="Declined"
  args={{
    view: {
      _tag: "ready",
      request: {
        ...OFFSITE_UPDATE,
        status: "declined",
        canDecide: false,
        decision: {
          by: { memberId: "member_austin", name: "" },
          at: OFFSITE_DECIDED_AT,
          publishedVersionNumber: null,
        },
      },
    },
  }}
/>

<Story
  name="Replaced by a newer request"
  args={{
    view: { _tag: "ready", request: { ...OFFSITE_UPDATE, status: "superseded", canDecide: false } },
  }}
/>
