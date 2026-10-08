<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import { forgetInviteCode, rememberInviteCode } from "$lib/components/auth/inviteCode";
  import OrganisationForm from "./OrganisationForm.svelte";
  import OrganisationFormStoryFrame from "./OrganisationFormStoryFrame.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Onboarding/Workspace form",
    parameters: {
      layout: "fullscreen",
      sveltekit_experimental: {
        state: { page: { url: new URL("https://app.reintersect.com/onboarding/workspace") } },
      },
    },
    beforeEach: () => forgetInviteCode(),
  });

  const NAME_FIELD = { name: "Your workspace's name" };

  const CODE_FIELD = { name: "Invite code" };

  const withCodeFromLink = () => {
    rememberInviteCode(new URL("https://app.reintersect.com/auth?code=K7QF2MXP"));

    return forgetInviteCode;
  };

  const submit = async (canvasElement: HTMLElement, code?: string) => {
    const canvas = within(canvasElement);

    await userEvent.type(canvas.getByRole("textbox", NAME_FIELD), "Acme");
    if (code) await userEvent.type(canvas.getByRole("textbox", CODE_FIELD), code);
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));

    return canvas;
  };

  const rejectsCode =
    (line: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const canvas = await submit(canvasElement, "K7QF2MXP");

      await expect(await canvas.findByText(line)).toBeVisible();
      await expect(canvas.getByRole("textbox", CODE_FIELD)).toHaveAttribute("aria-invalid", "true");
    };
</script>

<Story
  name="With access"
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).queryByRole("textbox", CODE_FIELD)).toBeNull();
  }}
>
  <OrganisationFormStoryFrame workspaceAccess>
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Without access"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.type(canvas.getByRole("textbox", NAME_FIELD), "Acme");
    await expect(canvas.getByRole("button", { name: "Continue" })).toBeDisabled();
  }}
>
  <OrganisationFormStoryFrame workspaceAccess={false}>
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Without access, code from link"
  beforeEach={withCodeFromLink}
  play={async ({ canvasElement }) => {
    await expect(within(canvasElement).getByRole("textbox", CODE_FIELD)).toHaveValue("K7QF2MXP");
  }}
>
  <OrganisationFormStoryFrame workspaceAccess={false}>
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Connect arrival without access"
  play={async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("textbox", CODE_FIELD)).toBeNull();
    await userEvent.type(canvas.getByRole("textbox", NAME_FIELD), "Acme");
    await expect(canvas.getByRole("button", { name: "Continue" })).toBeEnabled();
  }}
>
  <OrganisationFormStoryFrame workspaceAccess={false}>
    <OrganisationForm hideHeader connectInvite="connect-invite-token" />
  </OrganisationFormStoryFrame>
</Story>

<Story name="Code not found" play={rejectsCode("That code doesn't exist. Check it and try again.")}>
  <OrganisationFormStoryFrame workspaceAccess={false} response="not_found">
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story name="Code used up" play={rejectsCode("That code has been used up.")}>
  <OrganisationFormStoryFrame workspaceAccess={false} response="used_up">
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story name="Code expired" play={rejectsCode("That code has expired.")}>
  <OrganisationFormStoryFrame workspaceAccess={false} response="expired">
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Own workspace's referral code"
  play={rejectsCode(
    "That's your own workspace's referral code. Ask someone at another team for theirs.",
  )}
>
  <OrganisationFormStoryFrame workspaceAccess={false} response="own_workspace">
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Access required"
  play={async ({ canvasElement }) => {
    const canvas = await submit(canvasElement);
    await expect(
      await canvas.findByText("Enter an invite code to create a workspace."),
    ).toBeVisible();
  }}
>
  <OrganisationFormStoryFrame workspaceAccess response="access_required">
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story
  name="Submitting"
  play={async ({ canvasElement }) => {
    const canvas = await submit(canvasElement, "K7QF2MXP");
    await expect(await canvas.findByRole("button", { name: /Please wait/ })).toBeDisabled();
  }}
>
  <OrganisationFormStoryFrame workspaceAccess={false}>
    <OrganisationForm hideHeader />
  </OrganisationFormStoryFrame>
</Story>

<Story name="New workspace dialog, without access" beforeEach={withCodeFromLink}>
  <OrganisationFormStoryFrame workspaceAccess={false}>
    <OrganisationForm renderInCard={false} />
  </OrganisationFormStoryFrame>
</Story>
