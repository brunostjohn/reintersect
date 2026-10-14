<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { MaybeStaticContent, READ_ONLY_COMPACT_CONFIG } from "@reintersect/tiptap-svelte";
  import ChatAttachmentTray from "./ChatAttachmentTray.svelte";
  import TrayStoryProvider from "./TrayStoryProvider.svelte";
  import { TRAY_VIDEO } from "./trayStoryFixtures";

  interface Props {
    theme?: StoryTheme;
  }

  const { theme }: Props = $props();

  let replied = $state.raw<ReadonlyArray<JSONContent>>([]);

  const draft = $derived({
    type: "doc",
    content:
      replied[0]?.type === "quote" ? [...replied] : [{ type: "paragraph", content: [...replied] }],
  });
</script>

<TrayStoryProvider {theme} class="gap-4 px-4">
  <p class="text-xs text-muted-foreground">
    Pause the video to react to or reply at a moment. Open the transcript to quote a line.
  </p>

  <div class="pl-11">
    <ChatAttachmentTray items={TRAY_VIDEO} onreply={(content) => (replied = content)} />
  </div>

  {#if replied.length > 0}
    <section
      class="ml-11 flex max-w-md flex-col gap-2 rounded-xl border border-border/70 bg-muted/30 px-3 py-2.5"
      data-story-reply=""
    >
      <span class="text-xs font-medium text-muted-foreground">Inline reply draft</span>
      <MaybeStaticContent
        content={draft}
        memoKey={`tray-moment-reply:${JSON.stringify(replied)}`}
        type="comments"
        config={READ_ONLY_COMPACT_CONFIG}
        class="text-sm"
      />
    </section>
  {/if}
</TrayStoryProvider>
