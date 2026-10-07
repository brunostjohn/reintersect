<script lang="ts">
  import type { ConnectPeerKind } from "@reintersect/effect/schema/connectView";
  import { isConnectChatProvider } from "@reintersect/effect/schema/connect";
  import { cn } from "@reintersect/ui/utils";
  import ChatPeerGlyph from "./ChatPeerGlyph.svelte";
  import { externalAuthorSubtitle } from "./externalAuthor";
  import {
    META_CHIP_ICON_CLASS,
    META_CHIP_LABEL_CLASS,
    META_CHIP_SIZE_CLASS,
    type MetaChipSize,
    QUALIFIER_CHIP_CLASS,
  } from "./metaChip";

  interface Props {
    workspaceName: string;
    peerKind: ConnectPeerKind | null;
    variant?: "chip" | "subtitle";
    size?: MetaChipSize;
    class?: string;
  }

  const {
    workspaceName,
    peerKind,
    variant = "chip",
    size = "inline",
    class: className,
  }: Props = $props();

  const label = $derived(
    peerKind === null ? workspaceName : externalAuthorSubtitle({ workspaceName, peerKind }),
  );
</script>

<span
  class={cn(
    variant === "chip"
      ? [QUALIFIER_CHIP_CLASS, META_CHIP_SIZE_CLASS[size], "min-w-0 max-w-full"]
      : "flex h-3 min-w-0 items-center gap-1 text-xs leading-none text-muted-foreground",
    className,
  )}
>
  {#if isConnectChatProvider(peerKind)}
    <ChatPeerGlyph provider={peerKind} class={META_CHIP_ICON_CLASS} />
  {/if}
  <span class={META_CHIP_LABEL_CLASS}>{label}</span>
</span>
