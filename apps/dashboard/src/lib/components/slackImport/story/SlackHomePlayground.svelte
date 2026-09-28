<script lang="ts">
  import { untrack } from "svelte";
  import HomeSetupWithSlackImport from "$lib/components/slackImport/home/HomeSetupWithSlackImport.svelte";
  import { useSlackImportHome } from "$lib/components/slackImport/home/slackImportHome.svelte";
  import { StorySetupChecklist } from "$lib/story/flows/storySetupChecklist.svelte";

  interface Props {
    workspaceName: string;
  }

  const { workspaceName }: Props = $props();

  const home = useSlackImportHome();
  const checklist = untrack(() => new StorySetupChecklist(workspaceName));
</script>

<div class="mx-auto flex w-full max-w-2xl flex-col gap-6 px-4 py-10">
  <header class="flex flex-col gap-1">
    <!-- i18n-ignore: storybook playground -->
    <p class="text-[13px] text-muted-foreground">{workspaceName} · Home</p>
    <!-- i18n-ignore: storybook playground -->
    <h1 class="text-2xl font-semibold tracking-[-0.02em]">Good morning, Maya</h1>
  </header>

  <HomeSetupWithSlackImport {checklist} {home} />

  <div class="flex flex-col gap-2" aria-hidden="true">
    {#each [0, 1, 2] as row (row)}
      <div class="h-14 rounded-xl border border-border/70 bg-muted/20"></div>
    {/each}
  </div>
</div>
