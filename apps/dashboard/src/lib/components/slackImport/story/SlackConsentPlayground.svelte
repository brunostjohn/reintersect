<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import SlackWorkspaceMark from "$lib/components/slackImport/connect/SlackWorkspaceMark.svelte";
  import { STORY_ORG_ID } from "$lib/story/fakeBackend/slackRows";

  interface Props {
    teamName: string;
    teamIconUrl: string;
    hint?: string;
    onAllow: () => void;
    onCancel: () => void;
  }

  const { teamName, teamIconUrl, hint, onAllow, onCancel }: Props = $props();

  const SCOPES = [
    "View messages and files in public channels you can see", // i18n-ignore: storybook playground
    "View the people in your workspace and their profiles", // i18n-ignore: storybook playground
    "View channel bookmarks, pins and custom emoji", // i18n-ignore: storybook playground
    "Post one announcement as you, if you choose to", // i18n-ignore: storybook playground
  ];
</script>

<div
  class="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
  role="dialog"
  aria-modal="true"
  aria-labelledby="slack-consent-title"
>
  <div
    class="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-border/70 bg-background p-5 text-foreground"
  >
    <div class="flex items-center gap-3">
      <SlackWorkspaceMark organizationId={STORY_ORG_ID} {teamName} {teamIconUrl} />
      <!-- i18n-ignore: storybook playground -->
      <p class="text-[13px] text-muted-foreground">{teamName}.slack.com</p>
    </div>

    <div class="flex flex-col gap-1.5">
      <h2
        id="slack-consent-title"
        class="text-balance text-lg font-semibold leading-tight tracking-[-0.02em]"
      >
        <!-- i18n-ignore: storybook playground -->
        Move to Reintersect wants access to {teamName}
      </h2>
      <!-- i18n-ignore: storybook playground -->
      <p class="text-[13px] text-muted-foreground">It will be able to:</p>
    </div>

    <ul class="flex flex-col gap-2">
      {#each SCOPES as scope (scope)}
        <li class="flex items-start gap-2 text-[13px] leading-5">
          <Check class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {scope}
        </li>
      {/each}
    </ul>

    {#if hint}
      <p class="rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">{hint}</p>
    {/if}

    <div class="flex gap-2">
      <button
        type="button"
        class="inline-flex h-9 flex-1 items-center justify-center rounded-md border border-border text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onCancel}
      >
        <!-- i18n-ignore: storybook playground -->
        Cancel
      </button>
      <button
        type="button"
        class="inline-flex h-9 flex-1 items-center justify-center rounded-md bg-brand-600 text-sm font-medium text-white transition-colors hover:bg-brand-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onclick={onAllow}
      >
        <!-- i18n-ignore: storybook playground -->
        Allow
      </button>
    </div>

    <!-- i18n-ignore: storybook playground -->
    <p class="text-center text-[11px] text-muted-foreground">
      A Storybook stand-in for Slack's consent page. Nothing leaves this tab.
    </p>
  </div>
</div>
