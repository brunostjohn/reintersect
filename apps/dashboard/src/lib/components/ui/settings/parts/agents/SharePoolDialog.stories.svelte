<script module lang="ts">
  import type { ComponentProps } from "svelte";
  import type { StoryPoolProps } from "./WorkspaceModelPoolStoryProvider.svelte";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SharePoolDialogStoryHost from "./SharePoolDialogStoryHost.svelte";
  import { STORY_POOL_VIEWER, storyPoolAccounts, storyShare } from "./storyPool";
  import WorkspaceModelPoolStoryProvider from "./WorkspaceModelPoolStoryProvider.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Settings/Share a subscription",
    parameters: { layout: "fullscreen" },
  });

  type HostProps = ComponentProps<typeof SharePoolDialogStoryHost>;

  const NOW = Date.now();
  const ACCOUNTS = storyPoolAccounts(NOW);
  const PERSONAL = [ACCOUNTS.myMax, ACCOUNTS.myCodex];
  const MY_SHARE = storyShare({
    auth: ACCOUNTS.myMax,
    memberId: STORY_POOL_VIEWER,
    name: "Bruno St John",
    reservePercent: 75,
  });
  const PHONE_VIEWPORT = { viewport: { value: "mobile2", isRotated: false } };
</script>

{#snippet dialog(props: StoryPoolProps, host: HostProps)}
  <WorkspaceModelPoolStoryProvider {...props}>
    <SharePoolDialogStoryHost {...host} />
  </WorkspaceModelPoolStoryProvider>
{/snippet}

<Story name="Loading your subscriptions"> {@render dialog({ personal: "loading" }, {})} </Story>

<Story name="Couldn't load your subscriptions"> {@render dialog({ personal: "error" }, {})} </Story>

<Story name="Nothing left to share">
  {@render dialog({ personal: [ACCOUNTS.myMax], shares: [MY_SHARE] }, {})}
</Story>

<Story name="Choose a subscription"> {@render dialog({ personal: PERSONAL }, {})} </Story>

<Story name="Share a chosen subscription">
  {@render dialog({ personal: PERSONAL }, { authId: ACCOUNTS.myMax.id })}
</Story>

<Story name="Change what I keep">
  {@render dialog(
    { personal: PERSONAL, shares: [MY_SHARE] },
    { authId: ACCOUNTS.myMax.id, reservePercent: 75 },
  )}
</Story>

<Story name="Choose a subscription on a phone" globals={PHONE_VIEWPORT}>
  {@render dialog({ personal: PERSONAL }, {})}
</Story>
