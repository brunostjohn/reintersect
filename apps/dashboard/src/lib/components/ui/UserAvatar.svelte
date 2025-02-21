<script lang="ts">
  import { Avatar } from "@reintersect/ui";
  import { getContext } from "svelte";

  const avatarColor = getContext("avatarColor");
</script>

<Avatar.Root>
  <Avatar.Fallback class={avatarColor ?? ""}>AB</Avatar.Fallback>
</Avatar.Root>
