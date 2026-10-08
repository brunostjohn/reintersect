<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import MemberMutationStoryProvider from "./MemberMutationStoryProvider.svelte";
  import MembersTablePlayground from "./MembersTablePlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace members",
    component: MembersTablePlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stateStory(state: "loading" | "error" | "empty" | "populated")}
  <AvatarDataStoryProvider>
    <MemberMutationStoryProvider>
      <MembersTablePlayground {state} />
    </MemberMutationStoryProvider>
  </AvatarDataStoryProvider>
{/snippet}

<Story name="Loading" asChild>{@render stateStory("loading")}</Story>
<Story name="Error" asChild>{@render stateStory("error")}</Story>
<Story name="Empty" asChild>{@render stateStory("empty")}</Story>
<Story name="Populated" asChild>{@render stateStory("populated")}</Story>
<Story name="Mobile" asChild>
  <div class="max-w-[390px]">{@render stateStory("populated")}</div>
</Story>
