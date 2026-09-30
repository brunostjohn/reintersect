<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import Share from "@lucide/svelte/icons/share";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { useZeroMutation } from "$lib/components/zero";
  import RecapShareDialog from "./RecapShareDialog.svelte";
  import { publicRecapUrl } from "./recapLinks";

  interface Props {
    callId: string;
    shareToken: string | null;
    onCopy: (link: string) => void;
  }

  const { callId, shareToken, onCopy }: Props = $props();

  let open = $state(false);
  let placeholder = $state<string | null>(null);

  const share = useZeroMutation(() => ({
    mutator: mutators.calls.shareRecap,
    settlement: "authoritative",
    errorMessage: m.calls_recap_share_create_failed(),
  }));
  const unshare = useZeroMutation(() => ({
    mutator: mutators.calls.unshareRecap,
    settlement: "authoritative",
    errorMessage: m.calls_recap_share_stop_failed(),
  }));

  const settledToken = $derived(shareToken === placeholder ? null : shareToken);
  const link = $derived(settledToken === null ? null : publicRecapUrl(settledToken));
  const pending = $derived.by(() => {
    if (unshare.isPending) return "stop" as const;
    if (share.isPending || (placeholder !== null && shareToken === placeholder)) {
      return "create" as const;
    }

    return null;
  });

  const create = () => {
    const token = createId();

    placeholder = token;
    void share.mutate({ callId, token });
  };
</script>

<Button
  variant="ghost"
  size="sm"
  class="h-7 gap-1.5 px-2 text-[13px] text-muted-foreground hover:text-foreground"
  aria-haspopup="dialog"
  onclick={() => (open = true)}
>
  {#if link}
    <Globe class="size-3.5" />
    {m.calls_recap_share_shared()}
  {:else}
    <Share class="size-3.5" />
    {m.common_actions_share()}
  {/if}
</Button>

<RecapShareDialog
  bind:open
  {link}
  {pending}
  onCreate={create}
  onStop={() => void unshare.mutate({ callId })}
  {onCopy}
/>
