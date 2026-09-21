<script lang="ts">
  import { Switch } from "@reintersect/ui";
  import { typingIndicatorDevTools } from "$lib/devtools/typingIndicatorDevTools.svelte";

  const memberCounts = [0, 1, 2, 3, 4, 5];
</script>

<div class="flex h-full flex-col gap-5 overflow-y-auto p-4">
  <div>
    <h2 class="text-lg font-medium">Typing indicators</h2>
    <p class="mt-1 max-w-xl text-sm text-muted-foreground">
      Simulate typing with real workspace members through the normal Zero member query.
    </p>
  </div>

  <fieldset class="flex flex-col gap-2">
    <legend class="mb-2 text-sm font-medium">People typing</legend>
    <div class="flex flex-wrap gap-2">
      {#each memberCounts as count (count)}
        <button
          type="button"
          class="min-w-10 rounded-md border px-3 py-1.5 text-sm transition-colors hover:bg-muted"
          class:border-primary={typingIndicatorDevTools.selectedMemberCount === count}
          class:bg-primary={typingIndicatorDevTools.selectedMemberCount === count}
          class:text-primary-foreground={typingIndicatorDevTools.selectedMemberCount === count}
          disabled={count > typingIndicatorDevTools.workspaceMembers.length}
          aria-pressed={typingIndicatorDevTools.selectedMemberCount === count}
          onclick={() => (typingIndicatorDevTools.selectedMemberCount = count)}
        >
          {count}
        </button>
      {/each}
    </div>
  </fieldset>

  {#if typingIndicatorDevTools.memberLoadState === "error"}
    <p class="text-sm text-destructive">Could not load workspace members.</p>
  {:else if typingIndicatorDevTools.memberLoadState === "loading" && typingIndicatorDevTools.workspaceMembers.length === 0}
    <p class="text-sm text-muted-foreground">Loading workspace members…</p>
  {:else if typingIndicatorDevTools.workspaceMembers.length === 0}
    <p class="text-sm text-muted-foreground">No other workspace members are available.</p>
  {:else}
    <p class="text-sm text-muted-foreground">
      Available: {typingIndicatorDevTools.workspaceMembers.map(({ name }) => name).join(", ")}.
    </p>
  {/if}

  <div class="flex max-w-xl items-center justify-between gap-4 rounded-lg border p-3">
    <div>
      <label for="cycle-typing-count" class="text-sm font-medium">Cycle automatically</label>
      <p class="mt-0.5 text-xs text-muted-foreground">
        Add or remove one person every 2.5 seconds, between 0 and
        {typingIndicatorDevTools.selectedMemberCount}.
      </p>
    </div>
    <Switch
      id="cycle-typing-count"
      bind:checked={typingIndicatorDevTools.cycling}
      disabled={typingIndicatorDevTools.selectedMemberCount === 0}
    />
  </div>

  {#if typingIndicatorDevTools.cycling}
    <p class="text-sm text-muted-foreground">
      Currently showing:
      <span class="font-medium text-foreground"> {typingIndicatorDevTools.forcedMemberCount} </span>
    </p>
  {/if}

  <p class="text-xs text-muted-foreground">
    Choose 0 to return to live typing activity. Simulated members only replace empty indicators.
  </p>
</div>
