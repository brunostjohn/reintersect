<script lang="ts">
  import type { Snippet } from "svelte";
  import { setPushNotificationsContext } from "$lib/pushNotifications/context";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
  setPushNotificationsContext();
</script>

{@render children()}
