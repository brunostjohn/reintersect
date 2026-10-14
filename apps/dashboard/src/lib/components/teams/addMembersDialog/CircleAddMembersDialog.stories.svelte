<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { userEvent, within } from "storybook/test";
  import AddMembersDialogStoryProvider from "./AddMembersDialogStoryProvider.svelte";
  import CircleAddMembersDialog from "./CircleAddMembersDialog.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Add members dialog",
    component: CircleAddMembersDialog,
    parameters: { layout: "fullscreen" },
  });

  const searchFor = async () =>
    userEvent.type(await within(document.body).findByRole("textbox"), "ma");
</script>

<Story asChild name="Populated">
  <AddMembersDialogStoryProvider open><CircleAddMembersDialog /></AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Searching" play={searchFor}>
  <AddMembersDialogStoryProvider open><CircleAddMembersDialog /></AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Loading">
  <AddMembersDialogStoryProvider open state="loading"
    ><CircleAddMembersDialog /></AddMembersDialogStoryProvider
  >
</Story>

<Story asChild name="Error">
  <AddMembersDialogStoryProvider open state="error"
    ><CircleAddMembersDialog /></AddMembersDialogStoryProvider
  >
</Story>

<Story asChild name="Empty">
  <AddMembersDialogStoryProvider open state="empty"
    ><CircleAddMembersDialog /></AddMembersDialogStoryProvider
  >
</Story>
