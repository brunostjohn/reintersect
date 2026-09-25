<script lang="ts">
  import UserRound from "@lucide/svelte/icons/user-round";
  import { Avatar, cn } from "@reintersect/ui";

  interface Props {
    class?: string;
    imageUrl: string;
  }

  const { class: className, imageUrl }: Props = $props();
</script>

<Avatar.Root class={cn("bg-muted ring-1 ring-black/10 dark:ring-white/15", className)}>
  <Avatar.Image src={imageUrl} alt="" class="object-cover" />
  <Avatar.Fallback>
    <UserRound class="size-1/2 text-muted-foreground" />
  </Avatar.Fallback>
</Avatar.Root>
