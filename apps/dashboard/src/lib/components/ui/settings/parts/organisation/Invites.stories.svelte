<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import InvitesPlayground from "./InvitesPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Workspace invites",
    component: InvitesPlayground,
    parameters: { layout: "fullscreen" },
  });
</script>

{#snippet stateStory(state: "loading" | "error" | "empty" | "populated")}
  <AvatarDataStoryProvider><InvitesPlayground {state} /></AvatarDataStoryProvider>
{/snippet}

<Story name="Loading" asChild>{@render stateStory("loading")}</Story>
<Story name="Error" asChild>{@render stateStory("error")}</Story>
<Story name="Empty" asChild>{@render stateStory("empty")}</Story>
<Story name="Populated" asChild>{@render stateStory("populated")}</Story>
<Story name="Mobile" parameters={{ viewport: { defaultViewport: "mobile1" } }} asChild>
  <div class="max-w-[390px]">{@render stateStory("populated")}</div>
</Story>
