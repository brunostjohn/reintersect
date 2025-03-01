<script lang="ts">
  import { useSession } from "$lib/hooks";
  import { Avatar } from "@reintersect/ui";
  import { getContext } from "svelte";

  const avatarColor = getContext("avatarColor");
  const { user } = useSession();
  const initials = $derived(
    user?.firstName && user?.lastName ? `${user.firstName[0]}${user.lastName[0]}` : ""
  );
</script>

<Avatar.Root>
  <Avatar.Image src={user?.image} />
  <Avatar.Fallback class={avatarColor ?? ""}>{initials}</Avatar.Fallback>
</Avatar.Root>
