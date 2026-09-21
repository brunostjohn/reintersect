<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import UserRow from "./userRow.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Members user row",
    component: UserRow,
    parameters: { layout: "fullscreen" },
  });
</script>

<Story asChild name="Member">
  <AvatarDataStoryProvider>
    <UserRow
      firstName="Ada"
      lastName="Lovelace"
      id="member-other"
      user={{ firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null }}
    />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Joined user unavailable">
  <AvatarDataStoryProvider>
    <UserRow firstName="Ada" lastName="Lovelace" id="member-other" user={null} />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Current member">
  <AvatarDataStoryProvider>
    <UserRow
      firstName="Ada"
      lastName="Lovelace"
      id="member-story"
      user={{ firstName: "Ada", lastName: "Lovelace", name: "Ada Lovelace", image: null }}
    />
  </AvatarDataStoryProvider>
</Story>
