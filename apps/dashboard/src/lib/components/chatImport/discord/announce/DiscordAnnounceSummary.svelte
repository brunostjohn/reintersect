<script lang="ts">
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import StatusLine from "$lib/components/chatImport/StatusLine.svelte";

  interface Props {
    status: "done" | "skipped";
    line: string;
    messageUrl: Option.Option<string>;
  }

  const { status, line, messageUrl }: Props = $props();
</script>

<ul
  class="flex flex-col rounded-xl border border-border/70 px-4 py-4 text-[13px] leading-5 sm:px-5"
>
  <StatusLine {status}>
    <span class="flex flex-col items-start gap-1">
      <span>{line}</span>
      {#if Option.isSome(messageUrl)}
        <a
          href={messageUrl.value}
          target="_blank"
          rel="noopener noreferrer"
          class="inline-flex items-center gap-1 rounded-sm font-medium text-foreground underline decoration-foreground/30 underline-offset-4 transition-colors hover:decoration-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {m.chat_import_announce_discord_open_message()}
          <span class="sr-only"> {m.common_a11y_opens_in_new_tab()}</span>
          <ArrowUpRight class="size-3.5 text-muted-foreground" aria-hidden="true" />
        </a>
      {/if}
    </span>
  </StatusLine>
</ul>
