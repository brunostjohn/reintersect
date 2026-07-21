<script lang="ts">
  import MessageCircle from "@lucide/svelte/icons/message-circle";
  import { FacehashAvatar } from "@reintersect/ui";

  interface Props {
    id: string;
    name: string;
    subtitle?: string | null;
    imageUrl?: string;
    isSelf: boolean;
    onActivate: () => void;
  }

  const { id, name, subtitle, imageUrl, isSelf, onActivate }: Props = $props();
</script>

<div class="space-y-3">
  <div class="flex items-center gap-3">
    <FacehashAvatar {id} {name} {imageUrl} class="size-9 shrink-0" />
    <div class="min-w-0">
      <p class="truncate text-sm font-semibold">{name}</p>
      {#if subtitle}
        <p class="text-muted-foreground truncate text-xs">{subtitle}</p>
      {/if}
    </div>
  </div>
  {#if !isSelf}
    <button
      type="button"
      onclick={onActivate}
      class="flex h-8 w-full items-center justify-center gap-1.5 rounded-md bg-brand-600 text-xs font-medium text-white transition-colors hover:bg-brand-700"
    >
      <MessageCircle class="size-3.5" />
      Message
    </button>
  {/if}
</div>
