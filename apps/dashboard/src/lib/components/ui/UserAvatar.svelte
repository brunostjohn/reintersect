<script lang="ts">
  import { Avatar, cn } from "@reintersect/ui";
  import { getContext } from "svelte";
  import { useSession } from "$lib/hooks";

  interface Props {
    placeholderClass?: string;
    imageClass?: string;
    class?: string;
  }

  const { placeholderClass, imageClass, class: className }: Props = $props();

  const avatarColor = getContext("avatarColor");
  const session = useSession();
  const { user } = $derived(session);
  const initials = $derived(
    user?.firstName && user?.lastName ? `${user.firstName[0]}${user.lastName[0]}` : ""
  );
</script>

<Avatar.Root class={className}>
  <Avatar.Image src={user?.image} class={imageClass} />
  <Avatar.Fallback class={cn(placeholderClass, avatarColor ?? "")}>{initials}</Avatar.Fallback>
</Avatar.Root>
