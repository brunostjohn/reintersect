<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { CONFIG_ISSUES, LAUNCHPAD_CONFIG, MIXED_CONFIG, REF_CONFIG } from "./consentFixtures";
  import InstallConfigPlayground from "./InstallConfigPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Apps/Install config form",
    component: InstallConfigPlayground,
    args: { schema: LAUNCHPAD_CONFIG },
  });
</script>

<Story
  name="Generated fields"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Webhook secret")).toHaveAttribute("type", "password");
    await expect(canvas.getByLabelText("Webhook secret")).toHaveValue("");
    await expect(canvas.getByLabelText("Preview limit")).toHaveValue("5");
    await expect(canvas.getByRole("switch", { name: "Post when a deploy fails" })).toBeChecked();
  }}
/>

<Story
  name="Fields behind $refs"
  args={{ schema: REF_CONFIG }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByLabelText("Vercel team")).toHaveAttribute("type", "text");
    await expect(canvas.getByLabelText("Deploy token")).toHaveAttribute("type", "password");
    await expect(canvas.getByLabelText("Build region")).toBeVisible();
  }}
/>

<Story
  name="Saved secret"
  args={{ configuredKeys: ["webhookSecret"] }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const secret = canvas.getByLabelText("Webhook secret");
    await expect(secret).toHaveValue("");
    await expect(secret).toHaveAccessibleDescription("Saved");
  }}
/>

<Story
  name="Errors"
  args={{ issues: CONFIG_ISSUES }}
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const team = canvas.getByLabelText("Vercel team");
    await expect(team).toHaveAttribute("aria-invalid", "true");
    await expect(canvas.getByText("Fill this in.")).toBeVisible();
    await expect(canvas.getByRole("alert")).toBeVisible();
    await userEvent.type(team, "northwind");
    await expect(team).not.toHaveAttribute("aria-invalid");
  }}
/>

<Story name="Disabled while installing" args={{ disabled: true }} />

<Story name="Choices, numbers and fields the form can't edit" args={{ schema: MIXED_CONFIG }} />

<Story name="No settings" args={{ schema: null }} />
