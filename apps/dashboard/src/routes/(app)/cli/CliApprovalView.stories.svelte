<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { CliDeviceRequest } from "./types";
  import CodeXml from "@lucide/svelte/icons/code-xml";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, fn, userEvent, within } from "storybook/test";
  import { resolve } from "$app/paths";
  import CliApprovalView from "./CliApprovalView.svelte";
  import CliCodeEntry from "./CliCodeEntry.svelte";
  import CliNotice from "./CliNotice.svelte";

  const onapprove = fn();
  const ondeny = fn();
  const onretry = fn();
  const oncode = fn();

  const CONFIRM_LABEL = "This code matches the one in my terminal";

  const REQUEST = {
    userCode: "BCDF-GHJK",
    host: "brunos-macbook-pro.local",
    requestedAt: new Date(Date.now() - 2 * 60_000),
    expiresAt: new Date(Date.UTC(2026, 9, 4, 14, 32)),
    workspaceName: "Northwind Labs",
  } satisfies CliDeviceRequest;

  const LONG_HOST_REQUEST = {
    ...REQUEST,
    host: "ci-runner-7f3a9c2e-build-pool-eu-west-1.internal.northwind-labs.example.com",
  } satisfies CliDeviceRequest;

  const LIGHT = { darkMode: { current: "light" } };
  const PHONE = { viewport: { value: "mobile1", isRotated: false } };

  const { Story } = defineMeta({
    title: "Dashboard/Apps/CLI sign-in",
    component: CliApprovalView,
    render: template,
    parameters: { layout: "fullscreen" },
    args: {
      view: { _tag: "loading" },
      onapprove,
      ondeny,
      onretry,
    },
  });
</script>

{#snippet template(args: ComponentProps<typeof CliApprovalView>)}
  <div class="mx-auto flex w-full max-w-lg flex-col px-4 py-8 sm:px-6">
    <CliApprovalView {...args} />
  </div>
{/snippet}

{#snippet entry()}
  <div class="mx-auto flex w-full max-w-lg flex-col px-4 py-8 sm:px-6">
    <CliCodeEntry {oncode} />
  </div>
{/snippet}

<Story name="Loading" />

<Story
  name="Load failed"
  args={{ view: { _tag: "failed" } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onretry.mockClear();
    await expect(canvas.getByRole("alert")).toHaveTextContent("Couldn't load this sign-in request");
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(onretry).toHaveBeenCalledOnce();
  }}
/>

<Story
  name="Code not found or expired"
  args={{ view: { _tag: "notFound" } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "This code doesn't work" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Enter a different code" })).toBeVisible();
  }}
/>

<Story
  name="Code entry"
  asChild
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByLabelText("Code from your terminal");
    oncode.mockClear();
    await userEvent.type(input, "bcdf");
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(canvas.getByRole("alert")).toHaveTextContent("Enter all 8 letters");
    await expect(oncode).not.toHaveBeenCalled();
    await userEvent.type(input, "ghjk");
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(oncode).toHaveBeenCalledWith("BCDF-GHJK");
  }}
>
  {@render entry()}
</Story>

<Story name="Code entry on a phone" asChild globals={PHONE}>{@render entry()}</Story>

<Story
  name="Waiting for approval"
  args={{ view: { _tag: "pending", request: REQUEST } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    onapprove.mockClear();
    ondeny.mockClear();
    await expect(canvas.getByText("BCDF-GHJK")).toBeVisible();
    await expect(canvas.getByText(REQUEST.host)).toBeVisible();
    await expect(canvas.getByText(REQUEST.workspaceName)).toBeVisible();
    await expect(canvas.getByText("2 minutes ago")).toBeVisible();
    await expect(canvas.getByText("Reintersect can't verify this name.")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("checkbox", { name: CONFIRM_LABEL }));
    await userEvent.click(canvas.getByRole("button", { name: "Approve" }));
    await expect(onapprove).toHaveBeenCalledWith(REQUEST);
    await userEvent.click(canvas.getByRole("button", { name: "Deny" }));
    await expect(ondeny).toHaveBeenCalledWith(REQUEST);
  }}
/>

<Story
  name="Code confirmed"
  args={{ view: { _tag: "pending", request: REQUEST } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("checkbox", { name: CONFIRM_LABEL }));
    await expect(canvas.getByRole("checkbox", { name: CONFIRM_LABEL })).toBeChecked();
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeEnabled();
  }}
/>

<Story
  name="Waiting for approval, light mode"
  parameters={LIGHT}
  args={{ view: { _tag: "pending", request: REQUEST } }}
/>

<Story
  name="Waiting for approval on a phone"
  globals={PHONE}
  args={{ view: { _tag: "pending", request: REQUEST } }}
/>

<Story
  name="Waiting for approval, long computer name"
  args={{ view: { _tag: "pending", request: LONG_HOST_REQUEST } }}
/>

<Story
  name="Approving"
  args={{ view: { _tag: "pending", request: REQUEST }, pending: "approve" }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("button", { name: "Approving…" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Deny" })).toBeDisabled();
  }}
/>

<Story name="Denying" args={{ view: { _tag: "pending", request: REQUEST }, pending: "deny" }} />

<Story
  name="Approve failed, no API key"
  args={{ view: { _tag: "pending", request: REQUEST, problem: "keyUnavailable" } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("alert")).toHaveTextContent("Couldn't create an API key");
    await userEvent.click(canvas.getByRole("checkbox", { name: CONFIRM_LABEL }));
    await expect(canvas.getByRole("button", { name: "Approve" })).toBeEnabled();
  }}
/>

<Story
  name="Answer didn't go through"
  args={{ view: { _tag: "pending", request: REQUEST, problem: "failed" } }}
/>

<Story
  name="Approved"
  args={{ view: { _tag: "approved", request: REQUEST } }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole("heading", { name: "Your terminal is signed in" })).toHaveFocus();
    await expect(canvas.getByRole("link", { name: "Manage API keys" })).toBeVisible();
  }}
/>

<Story
  name="Approved, light mode"
  parameters={LIGHT}
  args={{ view: { _tag: "approved", request: REQUEST } }}
/>

<Story name="Denied" args={{ view: { _tag: "denied", request: REQUEST } }} />

<Story name="Already approved" args={{ view: { _tag: "used", decision: "approved" } }} />

<Story name="Already denied" args={{ view: { _tag: "used", decision: "denied" } }} />

<Story name="CLI unavailable" args={{ view: { _tag: "unavailable" } }} />

<Story name="Opened inside another site" asChild>
  <div class="mx-auto flex w-full max-w-lg flex-col px-4 py-8 sm:px-6">
    <CliNotice
      icon={CodeXml}
      tone="warning"
      title={m.apps_cli_framed_title()}
      body={m.apps_cli_framed_body()}
    >
      <Button
        href={resolve("/(app)/cli")}
        target="_blank"
        rel="noopener noreferrer"
        variant="outline"
      >
        {m.apps_cli_framed_open()}
      </Button>
    </CliNotice>
  </div>
</Story>
