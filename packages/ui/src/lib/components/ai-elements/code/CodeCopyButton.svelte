<script lang="ts">
  import { CopyButton } from "#lib/components/ai-elements/copy-button/index.js";
  import { cn } from "#lib/utils.js";
  import { useCodeCopyButton } from "#lib/components/ai-elements/code/code-state.svelte.js";
  import type { CodeCopyButtonProps } from "#lib/components/ai-elements/code/types.js";

  let {
    ref = $bindable(null),
    variant = "ghost",
    size = "icon",
    class: className,
    ...rest
  }: CodeCopyButtonProps = $props();

  const copyButton = useCodeCopyButton();
</script>

<CopyButton
  class={cn("absolute top-2 right-2", className)}
  text={copyButton.code}
  {variant}
  {size}
  {...rest}
/>
