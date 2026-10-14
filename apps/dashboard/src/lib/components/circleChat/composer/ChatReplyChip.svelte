<script lang="ts">
  import type { InlineReplyTarget } from "$lib/components/circleChat/types";
  import CornerUpLeft from "@lucide/svelte/icons/corner-up-left";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { COMPOSER_SURFACE_CLASS } from "./composerSurface";

  interface Props {
    target: InlineReplyTarget | null;
    onclear: () => void;
  }

  const { target, onclear }: Props = $props();

  const label = $derived(
    target?.kind === "message"
      ? m.circle_chat_composer_replying_to({ name: target.author.shortName })
      : m.circle_chat_composer_replying_to_unavailable(),
  );
  const detail = $derived.by(() => {
    if (target?.kind !== "message") return "";
    if (target.snippet.trim() !== "") return target.snippet;
    if (target.attachmentCount > 0) {
      return m.circle_chat_composer_reply_attachments({ count: target.attachmentCount });
    }

    return "";
  });

  const keepEditorFocus = (event: PointerEvent) => event.preventDefault();
</script>

<div class={["relative", target ? "h-9" : "h-0"]}>
  {#if target}
    <div
      class={[
        "absolute inset-x-6 bottom-0 flex h-9 min-w-0 items-center gap-2 rounded-t-2xl border border-b-0 py-0.5 pr-1 pl-3 text-[13px]",
        COMPOSER_SURFACE_CLASS,
      ]}
      data-composer-reply=""
    >
      <CornerUpLeft class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span class="shrink-0 font-medium text-foreground/90">{label}</span>
      {#if detail}
        <span class="min-w-0 truncate text-muted-foreground">{detail}</span>
      {/if}
      <button
        type="button"
        class="ml-auto grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none max-md:size-8"
        aria-label={m.circle_chat_composer_cancel_reply()}
        onpointerdown={keepEditorFocus}
        onclick={onclear}
      >
        <X class="size-3.5" />
      </button>
    </div>
  {/if}
</div>
