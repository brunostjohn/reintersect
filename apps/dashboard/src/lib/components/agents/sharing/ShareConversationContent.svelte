<script lang="ts">
  import type { StagedCircleShare, StagedMemberShare, StagedShare } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import X from "@lucide/svelte/icons/x";
  import { Button, ScrollArea } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Debounced } from "runed";
  import { SvelteMap } from "svelte/reactivity";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import RowAvatar from "$lib/components/ui/RowAvatar.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { testIdProps } from "$lib/utils";
  import ShareSearchInput from "./ShareSearchInput.svelte";
  import { useConversationShares } from "./useConversationShares.svelte";

  const PEOPLE_RESULT_LIMIT = 6;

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
    queries.orgs.orgMembers({ search: searchValue.current.trim() || undefined }),
  );

  const shares = useConversationShares(() => ({ conversationId, onLeft }));

  const owner = $derived(convo.current?.member);
  const isOwner = $derived(convo.current?.memberId === auth.memberId);
  const memberGrants = $derived(convo.current?.sharedWithMembers ?? []);
  const circleGrants = $derived(convo.current?.sharedWithCircles ?? []);

  const grantedMemberIds = $derived(new Set(memberGrants.map(({ memberId }) => memberId)));
  const grantedTeamIds = $derived(new Set(circleGrants.map(({ teamId }) => teamId)));

  const searchTerms = $derived(
    searchValue.current.trim().toLowerCase().split(/\s+/).filter(Boolean),
  );

  const matchesSearch = (name: string) => {
    const lowered = name.toLowerCase();

    return searchTerms.every((term) => lowered.includes(term));
  };

  const peopleOptions = $derived(
    (orgMembers.current ?? [])
      .filter(
        (member) =>
          member.user &&
          member.id !== convo.current?.memberId &&
          member.id !== auth.memberId &&
          !grantedMemberIds.has(member.id) &&
          !staged.has(`member-${member.id}`),
      )
      .slice(0, PEOPLE_RESULT_LIMIT)
      .map(
        (member): StagedMemberShare => ({
          kind: "member",
          memberId: member.id,
          user: member.user ?? null,
        }),
      ),
  );

  const circleOptions = $derived(
    (myCircles.current ?? [])
      .flatMap(({ team }) => (team === undefined ? [] : [team]))
      .filter(
        (team) =>
          !(grantedTeamIds.has(team.id) || staged.has(`circle-${team.id}`)) &&
          (searchTerms.length === 0 || matchesSearch(team.name)),
      )
      .map(
        (team): StagedCircleShare => ({
          kind: "circle",
          teamId: team.id,
          name: team.name,
          emoji: team.emoji ?? null,
        }),
      ),
  );

  const alreadyShared = $derived.by((): StagedShare[] => {
    if (searchTerms.length === 0) return [];

    const ownerEntry: StagedShare[] =
      owner?.user && matchesSearch(owner.user.name)
        ? [{ kind: "member", memberId: owner.id, user: owner.user }]
        : [];
    const circleEntries = circleGrants.flatMap((grant): StagedShare[] =>
      grant.team && matchesSearch(grant.team.name)
        ? [
            {
              kind: "circle",
              teamId: grant.teamId,
              name: grant.team.name,
              emoji: grant.team.emoji ?? null,
            },
          ]
        : [],
    );
    const memberEntries = memberGrants.flatMap((grant): StagedShare[] =>
      grant.member?.user && matchesSearch(grant.member.user.name)
        ? [{ kind: "member", memberId: grant.memberId, user: grant.member.user }]
        : [],
    );

    return [...ownerEntry, ...circleEntries, ...memberEntries];
  });

  let isPending = $state(false);

  const handleStage = (entry: StagedShare) => {
    staged.set(
      entry.kind === "member" ? `member-${entry.memberId}` : `circle-${entry.teamId}`,
      entry,
    );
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
          Sharing...
        {:else}
          Share
        {/if}
      </Button>
    {/if}

    <div class="flex flex-col gap-2">
      <p class="text-sm font-medium text-muted-foreground">People with access</p>

      <ScrollArea.Root class="max-h-60">
        <div class="flex flex-col gap-1">
          {#if owner}
            <div
              class="flex items-center justify-between rounded-md py-1.5"
              {...testIdProps("shareAccessRow")}
            >
              <div class="flex min-w-0 items-center gap-2">
                <RowAvatar memberId={owner.id} user={owner.user ?? null} class="size-8 shrink-0" />
                <span class="min-w-0 truncate text-sm">{owner.user?.name}</span>
              </div>
              <span class="shrink-0 text-xs text-muted-foreground">Owner</span>
            </div>
          {/if}

          {#each circleGrants as grant (grant.id)}
            {#if grant.team}
              <div
                class="flex items-center justify-between rounded-md py-1.5"
                {...testIdProps("shareAccessRow")}
              >
                <div class="flex min-w-0 items-center gap-2">
                  <span
                    class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-base"
                  >
                    {grant.team.emoji ?? "#"}
                  </span>
                  <span class="min-w-0 truncate text-sm">{grant.team.name}</span>
                </div>

                {#if isOwner}
                  {@render removeButton(`Stop sharing with ${grant.team.name}`, () =>
                    shares.removeCircle(grant.teamId),
                  )}
                {/if}
              </div>
            {/if}
          {/each}

          {#each memberGrants as grant (grant.id)}
            <div
              class="flex items-center justify-between rounded-md py-1.5"
              {...testIdProps("shareAccessRow")}
            >
              <div class="flex min-w-0 items-center gap-2">
                <RowAvatar
                  memberId={grant.memberId}
                  user={grant.member?.user ?? null}
                  class="size-8 shrink-0"
                />
                <span class="min-w-0 truncate text-sm">{grant.member?.user?.name}</span>
              </div>

              {#if isOwner}
                {@render removeButton(
                  `Stop sharing with ${grant.member?.user?.name ?? "this member"}`,
                  () => shares.removeMember(grant.memberId),
                )}
              {:else if grant.memberId === auth.memberId}
                <Button
                  size="sm"
                  variant="ghost"
                  class="h-7 shrink-0 px-2 text-xs text-muted-foreground"
                  onclick={() => void shares.leave()}
                >
                  Leave
                </Button>
              {/if}
            </div>
          {/each}
        </div>
      </ScrollArea.Root>
    </div>
  {/if}
</div>

{#snippet removeButton(label: string, onRemove: () => void)}
  <button
    type="button"
    aria-label={label}
    class="rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
    onclick={onRemove}
  >
    <X class="size-3.5" />
  </button>
{/snippet}
