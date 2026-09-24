<script lang="ts">
  import { Avatar } from "@reintersect/ui";

  interface Props {
    name: string;
    imageUrl?: string;
  }

  const { name, imageUrl }: Props = $props();

  const initials = $derived(
    name
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join(""),
  );
</script>

<Avatar.Root
  role="img"
  aria-label={name}
  title={name}
  class="size-6 shrink-0 ring-1 ring-black/10 dark:ring-white/15"
>
  {#if imageUrl}
    <Avatar.Image src={imageUrl} alt="" class="object-cover" />
  {/if}

  <Avatar.Fallback class="bg-muted text-muted-foreground text-[11px] font-medium">
    {initials}
  </Avatar.Fallback>
</Avatar.Root>
