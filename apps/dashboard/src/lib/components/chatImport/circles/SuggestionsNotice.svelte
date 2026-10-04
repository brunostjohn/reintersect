<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button, cn } from "@reintersect/ui";
  import { BAR_BUTTON_CLASS } from "./rowStyles";
  import { useWorkbench } from "./workbench.svelte";

  interface Suggestion {
    readonly text: string;
    readonly acceptLabel: string;
    readonly accept: () => void;
    readonly dismiss: () => void;
  }

  const workbench = useWorkbench();
  const { draft, ui, actions } = workbench;

  const suggestions = $derived(draft.review.suggestions);
  const feeds = $derived(m.chat_import_count_more_app_feeds({ count: suggestions.feeds.length }));
  const inactive = $derived(
    m.chat_import_count_inactive_channels({ count: suggestions.inactive.length }),
  );
  const items = $derived.by(() => {
    if (suggestions.feeds.length === 0) return inactive;
    if (suggestions.inactive.length === 0) return feeds;

    return m.chat_import_suggestions_both({ feeds, inactive });
  });
  const leaving = $derived(suggestions.feeds.length + suggestions.inactive.length > 0);
  const returning = $derived(suggestions.people.length > 0);

  const settle = (origin: HTMLElement, change: () => void) => {
    ui.focus.keep(origin);
    change();
  };
</script>

{#snippet notice({ text, acceptLabel, accept, dismiss }: Suggestion)}
  <div
    class="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-muted/50 px-4 py-2.5"
    role="status"
  >
    <p class="min-w-48 flex-1 text-pretty text-[13px] leading-5 tabular-nums">{text}</p>
    <div class="flex shrink-0 items-center gap-1.5">
      <Button
        variant="outline"
        size="sm"
        class={cn(BAR_BUTTON_CLASS, "bg-background")}
        onclick={(event) => settle(event.currentTarget, accept)}
      >
        {acceptLabel}
      </Button>
      <Button
        variant="ghost"
        size="sm"
        class={BAR_BUTTON_CLASS}
        onclick={(event) => settle(event.currentTarget, dismiss)}
      >
        {m.common_actions_dismiss()}
      </Button>
    </div>
  </div>
{/snippet}

{#if leaving || returning}
  <div class="flex flex-col gap-2">
    {#if returning}
      {@render notice({
        text: m.chat_import_people_found({ count: suggestions.people.length }),
        acceptLabel: m.chat_import_people_accept({ count: suggestions.people.length }),
        accept: actions.bringBackPeople,
        dismiss: draft.review.dismissPeople,
      })}
    {/if}

    {#if leaving}
      {@render notice({
        text: m.chat_import_suggestions_found({ items }),
        acceptLabel: workbench.copy.leaveSuggested,
        accept: actions.acceptSuggestions,
        dismiss: draft.review.dismissSuggestions,
      })}
    {/if}
  </div>
{/if}
