<script lang="ts">
  import SlackGlyph from "@reintersect/connect-svelte/components/SlackGlyph";
  import { m } from "@reintersect/copy/messages";
  import { analytics } from "$lib/analytics";

  interface Props {
    channelName: string;
    href: string;
  }

  const { channelName, href }: Props = $props();
</script>

<p class="flex min-w-0 items-center gap-1.5 text-[13px] leading-5 text-muted-foreground">
  <SlackGlyph class="size-3.5 shrink-0" />
  <span class="min-w-0 truncate">{m.slack_archive_origin_line({ channel: channelName })}</span>
  <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
  <a
    {href}
    class="shrink-0 rounded-sm font-medium text-foreground/80 underline-offset-4 transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={() => analytics.capture("slack_archive_opened", { source: "post_marker" })}
  >
    {m.slack_archive_origin_view()}
  </a>
</p>
