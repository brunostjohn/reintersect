<script lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { Avatar, cn } from "@reintersect/ui";

  interface Props {
    src?: string | null;
    name?: string;
    orgId: string;
    class?: string;
    imageClass?: string;
    fallbackClass?: string;
  }

  const { src, name, orgId, class: className, imageClass, fallbackClass }: Props = $props();

  const hash = $derived(stringHash(orgId));
  const bgColor = $derived(getColor(DEFAULT_COLORS, hash % DEFAULT_COLORS.length));

  const initials = $derived(name?.slice(0, 2).toUpperCase() ?? "");
</script>

<Avatar.Root class={cn("rounded-md ring-1 ring-black/10 dark:ring-white/15", className)}>
  {#if src}
    <Avatar.Image {src} alt={name} class={imageClass} />
  {/if}
  <Avatar.Fallback
    class={cn("rounded-md font-medium text-white", fallbackClass)}
    style="background-color: {bgColor}"
  >
    {initials}
  </Avatar.Fallback>
</Avatar.Root>
