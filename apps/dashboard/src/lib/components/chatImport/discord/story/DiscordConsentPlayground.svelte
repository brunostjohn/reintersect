<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import SlackWorkspaceMark from "$lib/components/chatImport/connect/SlackWorkspaceMark.svelte";
  import { STORY_ORG_ID } from "$lib/story/fakeBackend/slackRows";

  interface Props {
    serverName: string;
    serverIconUrl: string;
    hint?: string;
    onAuthorize: (administrator: boolean) => void;
    onCancel: () => void;
  }

  const { serverName, serverIconUrl, hint, onAuthorize, onCancel }: Props = $props();

  const SCOPES = [
    "Add a bot to a server", // i18n-ignore: storybook playground
    "Create commands", // i18n-ignore: storybook playground
  ];

  let administrator = $state(true);
</script>

<div
  class="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
  role="dialog"
  aria-modal="true"
  aria-labelledby="discord-consent-title"
>
  <div
    class="flex w-full max-w-sm flex-col gap-5 rounded-xl border border-border/70 bg-background p-5 text-foreground"
  >
    <div class="flex items-center gap-3">
      <SlackWorkspaceMark
        organizationId={STORY_ORG_ID}
        teamName={serverName}
        teamIconUrl={serverIconUrl}
      />
      <!-- i18n-ignore: storybook playground -->
      <p class="text-[13px] text-muted-foreground">Add to server: {serverName}</p>
    </div>

    <div class="flex flex-col gap-1.5">
      <h2
        id="discord-consent-title"
        class="text-balance text-lg font-semibold leading-tight tracking-[-0.02em]"
      >
        <!-- i18n-ignore: storybook playground -->
        Move to Reintersect wants to join {serverName}
      </h2>
      <!-- i18n-ignore: storybook playground -->
      <p class="text-[13px] text-muted-foreground">This will allow the developer to:</p>
    </div>

    <ul class="flex flex-col gap-2">
      {#each SCOPES as scope (scope)}
        <li class="flex items-start gap-2 text-[13px] leading-5">
          <Check class="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {scope}
        </li>
      {/each}
      <li class="text-[13px] leading-5">
        <label class="flex items-start gap-2">
          <input
            type="checkbox"
            class="mt-1 size-3.5 accent-foreground"
            bind:checked={administrator}
          >
          <!-- i18n-ignore: storybook playground -->
          <span>Administrator</span>
        </label>
      </li>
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
        onclick={() => onAuthorize(administrator)}
      >
        <!-- i18n-ignore: storybook playground -->
        Authorize
      </button>
    </div>

    <!-- i18n-ignore: storybook playground -->
    <p class="text-center text-[11px] text-muted-foreground">
      A Storybook stand-in for Discord's add-a-bot page. Untick Administrator to see what happens
      without it. Nothing leaves this tab.
    </p>
  </div>
</div>
