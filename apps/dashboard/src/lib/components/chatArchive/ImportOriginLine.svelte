<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { analytics } from "$lib/analytics";
  import { PROVIDER_GLYPHS } from "./archiveProvider";

  interface Props {
    provider: ChatImportProvider;
    channelName: string;
    href: string;
  }

  const { provider, channelName, href }: Props = $props();

  const Glyph = $derived(PROVIDER_GLYPHS[provider]);
</script>

<p class="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
  <Glyph class="size-3.5 shrink-0" />
  <span class="min-w-0 truncate">
    {m.chat_archive_origin_line({ channel: channelName, provider })}
  </span>
  <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
  <a
    {href}
    class="shrink-0 rounded-sm font-medium text-foreground/80 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={() => analytics.capture("import_archive_opened", { provider, source: "post_marker" })}
  >
    {m.chat_archive_origin_view()}
  </a>
</p>
