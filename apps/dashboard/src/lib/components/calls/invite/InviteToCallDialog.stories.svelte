<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import InviteToCallDialogPlayground from "./InviteToCallDialogPlayground.svelte";

  const body = () => within(document.body);

  const SEVERAL_WRONG_EMAILS = [
    "sam@example",
    "tom@",
    "already@example.com",
    "priya@example.com",
    "guest@example.com",
    "guest@example.com",
  ]
    .map((email) => `${email},`)
    .join("");

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Invite to call dialog",
    component: InviteToCallDialogPlayground,
  });
</script>

<Story name="Empty" asChild>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Filled"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Guests by email"), "guest@example.com,");
  }}
>
  <AvatarDataStoryProvider
    ><InviteToCallDialogPlayground status="scheduled" /></AvatarDataStoryProvider
  >
</Story>

<Story
  name="Already invited email"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Guests by email"), "already@example.com,");
  }}
>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Invalid email"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Guests by email"), "sam@example,");
  }}
>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Email added twice"
  asChild
  play={async () => {
    await userEvent.type(
      body().getByLabelText("Guests by email"),
      "guest@example.com,guest@example.com,",
    );
  }}
>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Several wrong emails"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Guests by email"), SEVERAL_WRONG_EMAILS);
  }}
>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground /></AvatarDataStoryProvider>
</Story>

<Story
  name="Sending"
  asChild
  play={async () => {
    await userEvent.type(body().getByLabelText("Guests by email"), "guest@example.com,");
    await userEvent.click(body().getByRole("button", { name: "Send invites" }));
  }}
>
  <AvatarDataStoryProvider><InviteToCallDialogPlayground sending /></AvatarDataStoryProvider>
</Story>

<Story name="People tab entry" asChild>
  <AvatarDataStoryProvider
    ><InviteToCallDialogPlayground surface="people" /></AvatarDataStoryProvider
  >
</Story>
