<script lang="ts">
  import { useAuthContext } from "$lib/components/authGuard/context";
  import DesktopRecentPostsMenuContent from "$lib/components/DesktopRecentPostsMenuContent.svelte";

  const auth = useAuthContext();
</script>

{#key auth.memberId}
  <DesktopRecentPostsMenuContent workspaceMemberId={auth.memberId} />
{/key}
