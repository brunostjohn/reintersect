<script lang="ts">
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { provideReadMarkQueue } from "$lib/components/teams/postView/readMarkQueue.svelte";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import { usePostUnreadActivity } from "./usePostUnreadActivity.svelte";

  interface Props {
    options: () => Omit<ReturnType<Parameters<typeof usePostUnreadActivity>[0]>, "circleSlug">;
  }

  const { options }: Props = $props();

  setIdleContext();
  setAppShellContext();
  setNotificationReadContext();
  const queue = provideReadMarkQueue(() => options().postId);
  export const canMarkRepliesRead = () => queue.canMarkRead;
  usePostUnreadActivity(() => ({ ...options(), circleSlug: "friends" }));
</script>
