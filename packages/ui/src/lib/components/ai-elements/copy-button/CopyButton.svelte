<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "#lib/components/ui/button/index.js";
  import { UseClipboard } from "#lib/hooks/use-clipboard.svelte.js";
  import { cn } from "#lib/utils.js";
  import CheckIcon from "@lucide/svelte/icons/check";
  import CopyIcon from "@lucide/svelte/icons/copy";
  import XIcon from "@lucide/svelte/icons/x";
  import { scale } from "svelte/transition";
  import type { CopyButtonProps } from "#lib/components/ai-elements/copy-button/types.js";

  let {
    ref = $bindable(null),
    text,
    icon,
    animationDuration = 500,
    variant = "ghost",
    size = "icon",
    onCopy,
    class: className,
    tabindex = -1,
    children,
    ...rest
  }: CopyButtonProps = $props();

  let resolvedSize = $derived(size === "icon" && children ? "default" : size);

  let clipboard = new UseClipboard();
</script>

<Button
  bind:ref
  {variant}
  size={resolvedSize}
  {tabindex}
  class={cn("flex items-center gap-2", className)}
  type="button"
  name="copy"
  onclick={async () => {
		const status = await clipboard.copy(text);

		onCopy?.(status);
	}}
>
  {#if clipboard.status === "success"}
    <div in:scale={{ duration: animationDuration, start: 0.85 }}>
      <CheckIcon tabindex={-1} strokeWidth={1.8} />
      <span class="sr-only">{m.common_status_copied()}</span>
    </div>
  {:else if clipboard.status === "failure"}
    <div in:scale={{ duration: animationDuration, start: 0.85 }}>
      <XIcon tabindex={-1} strokeWidth={1.8} />
      <span class="sr-only">{m.common_feedback_failed_to_copy()}</span>
    </div>
  {:else}
    <div in:scale={{ duration: animationDuration, start: 0.85 }}>
      {#if icon}
        {@render icon()}
      {:else}
        <CopyIcon tabindex={-1} strokeWidth={1.8} />
      {/if}
      <span class="sr-only">{m.common_actions_copy()}</span>
    </div>
  {/if}
  {@render children?.()}
</Button>
