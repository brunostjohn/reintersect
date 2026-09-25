<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import RoleSelect from "./roleSelect.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Member role",
    component: RoleSelect,
  });
</script>

<Story asChild name="Owner is read-only">
  <AvatarDataStoryProvider>
    <RoleSelect value="owner" id="member-owner" />
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Current member is read-only">
  <AvatarDataStoryProvider>
    <RoleSelect value="admin" id="member-story" />
  </AvatarDataStoryProvider>
</Story>
