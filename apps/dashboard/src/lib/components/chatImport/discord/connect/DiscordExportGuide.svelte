<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import { m } from "@reintersect/copy/messages";
  import { Button, cn, copyTextToClipboard, useActionFeedback } from "@reintersect/ui";
  import { Duration } from "effect";
  import {
    DISCORD_CHAT_EXPORTER_URL,
    DISCORD_EXPORT_COMMAND,
    DISCORD_EXPORT_COMMAND_TOKENS,
  } from "./discordExportCommand";

  interface Props {
    class?: string;
  }

  const { class: className }: Props = $props();

  const copyFeedback = useActionFeedback(() => ({
    runningMinDuration: Duration.zero,
    tooltips: {
      idle: m.chat_import_discord_connect_export_copy_command(),
      running: m.chat_import_discord_connect_export_copy_command(),
      completed: m.common_status_copied(),
    },
  }));

  const copyCommand = () =>
    void copyFeedback.run(() => copyTextToClipboard(DISCORD_EXPORT_COMMAND));

  const linkClass =
    "rounded-sm text-foreground underline decoration-muted-foreground/50 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
</script>

<div class={cn("flex flex-col gap-3", className)}>
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {m.chat_import_discord_connect_export_intro()}
  </p>

  <figure class="overflow-hidden rounded-xl border border-border/70 bg-muted/30">
    <figcaption
      class="flex items-center justify-between gap-2 border-b border-border/70 py-1 pl-4 pr-1.5"
    >
      <span class="min-w-0 text-pretty text-xs font-medium leading-4 text-muted-foreground">
        {m.chat_import_discord_connect_export_command_label()}
      </span>
      <Button
        variant="ghost"
        size="sm"
        class="h-7 shrink-0 gap-1.5 rounded-md px-2 text-xs"
        onclick={copyCommand}
      >
        {#if copyFeedback.completed}
          <Check class="size-3.5" aria-hidden="true" />
          {m.common_status_copied()}
        {:else}
          <Copy class="size-3.5" aria-hidden="true" />
          {m.chat_import_discord_connect_export_copy_command()}
        {/if}
      </Button>
    </figcaption>
    <code class="block px-4 py-3 font-mono text-xs leading-5 text-foreground">
      {#each DISCORD_EXPORT_COMMAND_TOKENS as token, index (index)}
        <span class="whitespace-nowrap">{token}</span>{" "}
      {/each}
    </code>
  </figure>

  <span class="sr-only" role="status"
    >{copyFeedback.completed ? m.common_status_copied() : ""}</span
  >

  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {m.chat_import_discord_connect_export_token_note()}
  </p>
  <p class="text-pretty text-[13px] leading-5 text-muted-foreground">
    {m.chat_import_discord_connect_export_zip_line()}
    <a class={linkClass} href={DISCORD_CHAT_EXPORTER_URL} target="_blank" rel="noreferrer">
      <!-- biome-ignore format: a line break here renders a visible space before the sr-only hint -->
      {m.chat_import_discord_connect_export_dce_link()}<span class="sr-only">
        {m.common_a11y_opens_in_new_tab()}</span
      >
    </a>
  </p>
</div>
