<script module lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MemberMutationStoryProvider from "./MemberMutationStoryProvider.svelte";
  import RoleSelect from "./roleSelect.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Member role",
    component: RoleSelect,
  });
</script>

<Story asChild name="Owner is read-only">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <RoleSelect value="owner" id="member-owner" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Current member is read-only">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <RoleSelect value="admin" id="member-story" />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Editable member">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <RoleSelect
        value="member"
        id="member-sofia"
        label={m.settings_workspace_member_row_role_for({ name: "Sofia Moreno" })}
      />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>

<Story asChild name="Editable admin">
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <RoleSelect
        value="admin"
        id="member-marcus"
        label={m.settings_workspace_member_row_role_for({ name: "Marcus Chen" })}
      />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
</Story>
