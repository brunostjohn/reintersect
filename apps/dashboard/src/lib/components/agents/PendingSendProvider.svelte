<script lang="ts">
  import type { Snippet } from "svelte";
  import { providePendingSendContext } from "$lib/components/agents/hooks/pendingSendContext.svelte";
  import { pendingAttachmentPreviews } from "$lib/components/agents/model/pendingAttachmentPreviews.svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();

  const auth = useAuthContext();
  const pending = providePendingSendContext();

  $effect(() => {
    auth.memberId;
    auth.orgId;

    return () => {
      pendingAttachmentPreviews.clear();
      pending.clear();
    };
  });
</script>

{@render children()}
