<script lang="ts">
  import type { PageProps } from "./$types";
  import { m } from "@reintersect/copy/messages";
  import { buttonVariants } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { page } from "$app/state";
  import DmCallView from "$lib/components/calls/dm/DmCallView.svelte";
  import {
    dmCallPartner,
    isPairCall,
    otherPairMemberId,
  } from "$lib/components/calls/dm/dmCallPartner";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";

  const { data }: PageProps = $props();

  const appShell = useAppShellContext();
  const zero = useZero();
  const flag = useCircleChatFlag();

  const { partnerMemberId, callId } = $derived(data);

  const callQuery = useZeroQuery(() =>
    flag.flagValue ? queries.calls.byId({ callId }) : undefined,
  );
  const call = $derived(
    callQuery.current && isPairCall(callQuery.current, partnerMemberId) ? callQuery.current : null,
  );
  const partnerId = $derived(
    (call && otherPairMemberId(call, zero.context?.memberId)) ?? partnerMemberId,
  );
  const personQuery = useZeroQuery(() => queries.people.person({ memberId: partnerId }));
  const partner = $derived(
    personQuery.current ? dmCallPartner(partnerId, personQuery.current.user) : null,
  );
  const missing = $derived(
    (flag.resolved && flag.flagValue === false) ||
      personQuery.notFound ||
      (callQuery.complete && call === null),
  );

  onMount(() => {
    appShell.setHideMobileTopbar(true);

    return () => {
      appShell.setHideMobileTopbar(false);
    };
  });

  useTitle((titleStore) => {
    if (partner) titleStore.title = m.calls_dm_title({ name: partner.name });
  });
</script>

<div class="h-full min-h-0 w-full">
  {#if call && partner}
    {#key call.id}
      <DmCallView
        {call}
        {partner}
        viewerMemberId={zero.context?.memberId}
        entry={page.state.callEntry}
      />
    {/key}
  {:else if missing}
    <div class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
      <p class="text-sm text-muted-foreground">{m.calls_dm_missing()}</p>
      <a
        href={resolve(`/people/${partnerMemberId}`)}
        class={buttonVariants({ variant: "outline", size: "sm" })}
      >
        {m.calls_dm_back_to_chat()}
      </a>
    </div>
  {/if}
</div>
