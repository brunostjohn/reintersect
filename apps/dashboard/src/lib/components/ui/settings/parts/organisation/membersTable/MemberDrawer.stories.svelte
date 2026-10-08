<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MemberDrawer from "./MemberDrawer.svelte";
  import MemberMutationStoryProvider from "./MemberMutationStoryProvider.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace member drawer",
    component: MemberDrawer,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet memberStory(role: string, id: string)}
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MemberDrawer
        open
        member={{ id, role, subtitle: "Founding engineer", user: { name: "Alexandria Montgomery", firstName: "Alexandria", lastName: "Montgomery", email: "alexandria.montgomery@example.com" } }}
      />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
{/snippet}

<Story name="Member" asChild>{@render memberStory("member", "member-other")}</Story>
<Story name="Owner role read-only" asChild>{@render memberStory("owner", "member-owner")}</Story>
<Story name="Current member read-only" asChild
  >{@render memberStory("admin", "member-story")}</Story
>
