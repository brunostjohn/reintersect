<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { cn } from "@reintersect/ui/utils";
  import { on } from "svelte/events";
  import { AgentMarkdown } from "$lib/components/agents/mdx";

  interface Props {
    content: string;
  }

  const { content }: Props = $props();

  let hiddenBelow = $state(false);

  const watchOverflow: Attachment<HTMLElement> = (box) => {
    const measure = () => {
      hiddenBelow = box.scrollTop + box.clientHeight < box.scrollHeight - 1;
    };
    const offScroll = on(box, "scroll", measure, { passive: true });

    if (typeof ResizeObserver === "undefined") return offScroll;

    const observer = new ResizeObserver(measure);

    observer.observe(box);
    if (box.firstElementChild) observer.observe(box.firstElementChild);

    return () => {
      observer.disconnect();
      offScroll();
    };
  };
</script>

<div class="relative">
  <div
    {@attach watchOverflow}
    class="max-h-40 overflow-y-auto overscroll-contain"
    data-clamped-markdown
  >
    <div>
      <AgentMarkdown
        {content}
        class="compactProse text-muted-foreground text-[13px] [&_:is(p,ol,ul,li,blockquote)]:text-muted-foreground"
      />
    </div>
  </div>

  <div
    aria-hidden="true"
    class={cn(
      "from-background pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t to-transparent transition-opacity duration-150",
      hiddenBelow ? "opacity-100" : "opacity-0",
    )}
  ></div>
</div>
