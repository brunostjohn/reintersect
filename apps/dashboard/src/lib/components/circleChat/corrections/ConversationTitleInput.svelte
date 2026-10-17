<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import { m } from "@reintersect/copy/messages";
  import { cn } from "@reintersect/ui/utils";
  import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { String } from "effect";
  import { untrack } from "svelte";
  import { useConversationCorrections } from "./corrections.svelte";

  interface Props {
    postId: string;
    title: string;
    class?: string;
    onclose: () => void;
  }

  const { postId, title, class: className, onclose }: Props = $props();

  const corrections = useConversationCorrections();

  let value = $state(untrack(() => title));
  const outcome = { settled: false };

  const finish = (save: boolean) => {
    if (outcome.settled) return;

    outcome.settled = true;

    const next = String.trim(value);

    if (save && String.isNonEmpty(next) && next !== String.trim(title)) {
      corrections.rename({ postId, title: next });
    }

    onclose();
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key === "Enter") {
      event.preventDefault();
      finish(true);
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      finish(false);
    }
  };

  const focusOnMount: Attachment<HTMLInputElement> = (node) => {
    const frame = requestAnimationFrame(() => {
      node.focus({ preventScroll: true });
      node.select();
    });

    return () => cancelAnimationFrame(frame);
  };
</script>

<input
  {@attach focusOnMount}
  bind:value
  type="text"
  maxlength={CONVERSATION_TITLE_MAX_LENGTH}
  aria-label={m.circle_chat_machine_title_label()}
  enterkeyhint="done"
  class={cn(
    "-mx-1.5 -my-[3px] block w-[calc(100%+0.75rem)] min-w-0 rounded-md border border-input bg-background px-1.5 py-0.5 text-[15px] font-semibold leading-5 text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring",
    className,
  )}
  onblur={() => finish(true)}
  onkeydown={handleKeydown}
  data-conversation-title-input=""
>
