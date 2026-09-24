<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import NoPermission from "$lib/components/notifications/NoPermission.svelte";
  import HomeSetup from "./HomeSetup.svelte";
  import HomeSetupPlayground from "./HomeSetupPlayground.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Home/Above the inbox",
    parameters: { layout: "fullscreen" },
  });

  const FRAME = "mx-auto flex w-full max-w-[704px] flex-col gap-6 px-4 py-10 sm:px-10";
  const noop = () => undefined;
</script>

{#snippet inboxStart()}
  <div class="flex items-center gap-3 text-xs text-muted-foreground">
    <span class="h-px flex-1 bg-border/70"></span>
    Inbox starts here
    <span class="h-px flex-1 bg-border/70"></span>
  </div>
{/snippet}

<Story name="Checklist, incomplete">
  <HomeSetupPlayground scenario="incomplete">
    <div class={FRAME}>
      <HomeSetup />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, still loading">
  <HomeSetupPlayground scenario="loading">
    <div class={FRAME}>
      <HomeSetup />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, everything done">
  <HomeSetupPlayground scenario="complete">
    <div class={FRAME}>
      <HomeSetup />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist, dismissed">
  <HomeSetupPlayground scenario="dismissed">
    <div class={FRAME}>
      <HomeSetup />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>

<Story name="Checklist and notification prompt">
  <HomeSetupPlayground scenario="incomplete">
    <div class={FRAME}>
      <HomeSetup />
      <NoPermission dismiss={noop} enable={noop} isPending={false} />
      {@render inboxStart()}
    </div>
  </HomeSetupPlayground>
</Story>
