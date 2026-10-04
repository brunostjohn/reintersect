<script module lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import DiscordGlyph from "$lib/components/chatImport/brand/DiscordGlyph.svelte";
  import SlackGlyph from "$lib/components/chatImport/brand/SlackGlyph.svelte";

  interface ProviderRow {
    readonly glyph: typeof SlackGlyph;
    readonly name: string;
    readonly description: string;
    readonly continueTitle: string;
  }

  const PROVIDER_ROWS: Readonly<Record<ChatImportProvider, ProviderRow>> = {
    slack: {
      glyph: SlackGlyph,
      name: m.chat_import_picker_slack_name(),
      description: m.chat_import_picker_slack_description(),
      continueTitle: m.chat_import_picker_continue_slack(),
    },
    discord: {
      glyph: DiscordGlyph,
      name: m.chat_import_picker_discord_name(),
      description: m.chat_import_picker_discord_description(),
      continueTitle: m.chat_import_picker_continue_discord(),
    },
  };

  const SKELETON_ROWS = ["first", "second"] as const;

  const LIST_CLASS =
    "flex flex-col divide-y divide-border/70 overflow-hidden rounded-xl border border-muted-foreground/20";

  const ROW_CLASS = "flex items-center gap-3.5 px-4 py-3.5 sm:px-5";
</script>

<script lang="ts">
  import type { SourcePickerHrefs, SourcePickerView } from "./types";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import { cn, Skeleton } from "@reintersect/ui";

  interface Props {
    view: SourcePickerView;
    hrefs: SourcePickerHrefs;
    class?: string;
  }

  const { view, hrefs, class: className }: Props = $props();
</script>

{#snippet row(provider: ChatImportProvider, title: string, detail: string)}
  {@const Glyph = PROVIDER_ROWS[provider].glyph}
  <li>
    <a
      href={hrefs[provider]}
      class={cn(
        ROW_CLASS,
        "group transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
      )}
    >
      <Glyph class="size-6 shrink-0" />
      <span class="min-w-0 flex-1">
        <span class="block text-sm font-medium">{title}</span>
        <span class="mt-0.5 block text-pretty text-[13px] leading-snug text-muted-foreground">
          {detail}
        </span>
      </span>
      <ChevronRight
        class="size-4 shrink-0 text-muted-foreground transition-transform duration-150 ease-out group-hover:translate-x-0.5 motion-reduce:transition-none"
        aria-hidden="true"
      />
    </a>
  </li>
{/snippet}

<div class={cn("flex flex-col gap-3", className)}>
  {#if view.kind === "loading"}
    <div class={LIST_CLASS} role="status" aria-label={m.common_status_loading()}>
      {#each SKELETON_ROWS as key (key)}
        <div class={ROW_CLASS} aria-hidden="true">
          <Skeleton class="size-6 shrink-0 rounded-md" />
          <div class="flex h-10 flex-1 flex-col justify-center gap-2">
            <Skeleton class="h-3.5 w-16" />
            <Skeleton class="h-3 w-3/4" />
          </div>
        </div>
      {/each}
    </div>
  {:else if view.kind === "continue"}
    {@const continuing = PROVIDER_ROWS[view.provider]}
    <ul class={LIST_CLASS} aria-label={m.chat_import_picker_sources_label()}>
      {@render row(
        view.provider,
        continuing.continueTitle,
        view.workspaceName
          ? m.chat_import_picker_continue_description({ workspace: view.workspaceName })
          : m.chat_import_picker_continue_description_unnamed(),
      )}
    </ul>
    <p class="text-pretty text-[13px] leading-snug text-muted-foreground">
      {m.chat_import_picker_one_at_a_time()}
    </p>
  {:else}
    <ul class={LIST_CLASS} aria-label={m.chat_import_picker_sources_label()}>
      {#each view.providers as provider (provider)}
        {@render row(provider, PROVIDER_ROWS[provider].name, PROVIDER_ROWS[provider].description)}
      {/each}
    </ul>
  {/if}
</div>
