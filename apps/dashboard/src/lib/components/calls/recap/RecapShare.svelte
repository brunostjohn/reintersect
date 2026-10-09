<script module lang="ts">
  import type { ShareLinkDialogCopy } from "$lib/components/publicLinks/ShareLinkDialog.svelte";
  import { m } from "@reintersect/copy/messages";

  export const RECAP_SHARE_COPY: ShareLinkDialogCopy = {
    title: m.calls_recap_share_title(),
    description: m.calls_recap_share_description(),
    offTitle: m.calls_recap_share_off_title(),
    offHint: m.calls_recap_share_off_hint(),
    onTitle: m.calls_recap_share_on_title(),
    onHint: m.calls_recap_share_on_hint(),
    linkLabel: m.calls_recap_share_link_label(),
    create: m.calls_recap_share_create(),
    creating: m.calls_recap_share_creating(),
    stop: m.calls_recap_share_stop(),
    stopping: m.calls_recap_share_stopping(),
  };
</script>

<script lang="ts">
  import Globe from "@lucide/svelte/icons/globe";
  import Share from "@lucide/svelte/icons/share";
  import { createId } from "@paralleldrive/cuid2";
  import { Button } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import ShareLinkDialog from "$lib/components/publicLinks/ShareLinkDialog.svelte";
  import { useZeroMutation, useZeroQuery } from "$lib/components/zero";
  import { publicRecapUrl } from "./recapLinks";

  interface Props {
    callId: string;
    shareToken: string | null;
    onCopy: (link: string) => Promise<void> | void;
  }

  const { callId, shareToken, onCopy }: Props = $props();

  const orgQuery = useZeroQuery(() => queries.orgs.current());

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

  const canCreate = $derived(orgQuery.current?.publicLinksEnabled !== false);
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

{#if canCreate || shareToken !== null}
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
{/if}

<ShareLinkDialog
  bind:open
  {link}
  {pending}
  copy={RECAP_SHARE_COPY}
  {canCreate}
  onCreate={create}
  onStop={() => void unshare.mutate({ callId })}
  {onCopy}
/>
