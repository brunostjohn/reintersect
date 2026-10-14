<script lang="ts">
  import type { StagedShare } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Debounced } from "runed";
  import { SvelteMap } from "svelte/reactivity";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useZeroQuery } from "$lib/components/zero";
  import SharedAccessList from "./SharedAccessList.svelte";
  import ShareSearchInput from "./ShareSearchInput.svelte";
  import {
    alreadySharedMatches,
    SHARE_PEOPLE_QUERY_LIMIT,
    searchTerms,
    shareableCircles,
    shareablePeople,
    stagedShareKey,
  } from "./shareOptions";
  import { useConversationShares } from "./useConversationShares.svelte";

  interface Props {
    conversationId: string;
    onLeft?: () => void;
    onDone?: () => void;
  }

  const { conversationId, onLeft, onDone }: Props = $props();

  const auth = useAuthContext();

  const convo = useZeroQuery(() => queries.ai.conversation({ id: conversationId }));
  const myCircles = useZeroQuery(() => queries.circles.myCircles());

  let search = $state("");
  const searchValue = new Debounced(() => search, 50);
  const staged = new SvelteMap<string, StagedShare>();

  const orgMembers = useZeroQuery(() =>
    queries.orgs.orgMembers({
      search: searchValue.current.trim() || undefined,
      limit: SHARE_PEOPLE_QUERY_LIMIT,
    }),
  );

  const shares = useConversationShares(() => ({ conversationId, onLeft }));

  const owner = $derived(convo.current?.member);
  const isOwner = $derived(convo.current?.memberId === auth.memberId);
  const memberGrants = $derived(convo.current?.sharedWithMembers ?? []);
  const circleGrants = $derived(convo.current?.sharedWithCircles ?? []);

  const grantedMemberIds = $derived(new Set(memberGrants.map(({ memberId }) => memberId)));
  const grantedTeamIds = $derived(new Set(circleGrants.map(({ teamId }) => teamId)));

  const terms = $derived(searchTerms(searchValue.current));

  const peopleOptions = $derived(
    shareablePeople({
      members: orgMembers.current ?? [],
      staged,
      grantedMemberIds,
      ownerMemberId: convo.current?.memberId,
      currentMemberId: auth.memberId,
    }),
  );

  const circleOptions = $derived(
    shareableCircles({
      memberships: myCircles.current ?? [],
      staged,
      grantedTeamIds,
      terms,
    }),
  );

  const alreadyShared = $derived(
    alreadySharedMatches({ owner, circleGrants, memberGrants, terms }),
  );

  let isPending = $state(false);

  const handleStage = (entry: StagedShare) => {
    staged.set(stagedShareKey(entry), entry);
    search = "";
  };

  const handleConfirm = async () => {
    if (isPending || staged.size === 0) return;
    isPending = true;

    const outcomes = await Promise.all(
      [...staged.values()].map((entry) =>
        entry.kind === "member" ? shares.addMember(entry.memberId) : shares.addCircle(entry.teamId),
      ),
    );

    isPending = false;

    if (!outcomes.every((outcome) => outcome.type === "success")) return;

    staged.clear();
    search = "";
    onDone?.();
  };
</script>

<div class="flex min-w-0 flex-col gap-4">
  {#if convo.current === undefined}
    <div class="flex justify-center py-8">
      <LoaderCircle class="text-muted-foreground size-5 animate-spin" />
    </div>
  {:else}
    {#if isOwner}
      <ShareSearchInput
        {staged}
        bind:search
        {circleOptions}
        {peopleOptions}
        {alreadyShared}
        onSelect={handleStage}
        onConfirm={handleConfirm}
      />

      <Button
        class="bg-brand-600 w-full text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={isPending || staged.size === 0}
        onclick={handleConfirm}
      >
        {#if isPending}
          <LoaderCircle class="size-4 animate-spin" />
          {m.common_status_sharing()}
        {:else}
          {m.common_actions_share()}
        {/if}
      </Button>
    {/if}

    <SharedAccessList {owner} {circleGrants} {memberGrants} {isOwner} {shares} />
  {/if}
</div>
