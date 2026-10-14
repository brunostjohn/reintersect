<script lang="ts">
  import type { HTMLAttributes } from "svelte/elements";

  interface Props extends HTMLAttributes<HTMLDivElement> {
    content?: unknown;
    memoKey?: string;
    type?: string;
    config?: unknown;
    imageColumn?: unknown;
  }

  const {
    content: _content,
    memoKey: _memoKey,
    type: _type,
    config: _config,
    imageColumn: _imageColumn,
    ...rest
  }: Props = $props();
</script>

<div data-testid="chat-body" {...rest}></div>
