<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { Button, Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { mutators, queries } from "@reintersect/zero";
  import { Debounced } from "runed";
  import { SvelteMap } from "svelte/reactivity";
  import { addMembersDialogState } from "$lib/components/teams/addMembersDialogState.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandlerFactory } from "$lib/utils";
  import ExistingMembersList from "./ExistingMembersList.svelte";
  import MemberSearchInput from "./MemberSearchInput.svelte";

  interface StagedMember {
    memberId: string;
    user: NonNullable<QueryResultType<typeof queries.orgs.orgMembers>[number]["user"]>;
  }

  const slug = $derived(addMembersDialogState.slug);
  const open = $derived(addMembersDialogState.open);
  let contentActive = $state(false);
  const queriesActive = $derived(open || contentActive);

  $effect(() => {
    if (open) contentActive = true;
  });

  let search = $state("");
  const searchValue = new Debounced(() => search, 50);
  const selectedMembers = new SvelteMap<string, StagedMember>();

  const z = useZero();
  const isPhone = new IsPhone();

  const thisCircleQuery = useZeroQuery(() =>
    queriesActive && slug ? queries.circles.thisCircle({ circleSlug: slug }) : undefined,
  );

  const orgMembersQuery = useZeroQuery(
    () => (queriesActive && slug ? queries.orgs.orgMembers({ search: undefined }) : undefined),
    { ttl: "1m" },
  );

  const existingMembersQuery = useZeroQuery(() =>
    queriesActive && slug
      ? queries.circles.members({ circleSlug: slug, searchValue: undefined })
      : undefined,
  );

  const circleDisplayName = $derived(
    `${thisCircleQuery.current?.emoji ?? ""} ${thisCircleQuery.current?.name ?? slug}`,
  );

  const existingMembers = $derived(
    existingMembersQuery.current?.filter((tm) => tm.member?.user) ?? [],
  );
  const orgMembersLoading = $derived(orgMembersQuery.loading || orgMembersQuery.stale);
  const existingMembersLoading = $derived(
    existingMembersQuery.loading || existingMembersQuery.stale,
  );

  const filteredResults = $derived.by(() => {
    const allMembers = orgMembersQuery.current;
    if (!allMembers) return [];
    const terms = searchValue.current?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    if (search.trim() && terms.length === 0) return [];
    return allMembers.filter((member) => {
      if (!member.user || selectedMembers.has(member.id)) return false;
      if (existingMembers.some((tm) => tm.member?.userId === member.userId)) return false;
      if (terms.length === 0) return true;
      const name = member.user.name.toLowerCase();
      const email = member.user.email?.toLowerCase() ?? "";
      return terms.every((t) => name.includes(t) || email.includes(t));
    });
  });

  const matchingExistingMembers = $derived.by(() => {
    const terms = searchValue.current?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    if (terms.length === 0) return [];
    return existingMembers.filter((tm) => {
      const name = tm.member?.user?.name?.toLowerCase() ?? "";
      const email = tm.member?.user?.email?.toLowerCase() ?? "";
      return terms.every((t) => name.includes(t) || email.includes(t));
    });
  });

  let isPending = $state(false);

  const handleSelectMember = (member: QueryResultType<typeof queries.orgs.orgMembers>[number]) => {
    if (!member.user) return;

    selectedMembers.set(member.id, {
      memberId: member.id,
      user: member.user,
    });
    search = "";
  };

  const handleConfirm = async () => {
    if (!slug || selectedMembers.size === 0) return;
    isPending = true;

    const members = [...selectedMembers.values()].map(({ memberId }) => ({
      id: createId(),
      memberId,
      role: "member" as const,
    }));

    const { client, server } = z.mutate(
      mutators.teamMember.batchAdd({ slug, members, createdAt: Date.now() }),
    );
    const reportFailure = standardErrorHandlerFactory(m.circles_add_members_failed());

    server.then((result) => {
      if (result.type === "error") reportFailure(result.error);
    }, reportFailure);

    const clientResult = await client.then(
      (result) => result,
      (error) => ({ type: "error", error }) as const,
    );

    isPending = false;

    if (clientResult.type === "error") {
      reportFailure(clientResult.error);

      return;
    }

    handleOpenChange(false);
  };

  const handleClosed = () => {
    if (addMembersDialogState.open) return;

    contentActive = false;
    search = "";
    selectedMembers.clear();
    isPending = false;
  };

  const handleOpenChange = (value: boolean) => {
    if (value) contentActive = true;
    else addMembersDialogState.open = false;
  };
</script>

{#if isPhone.current}
  <Drawer.Root open={!!slug && open} onOpenChange={handleOpenChange} fixed repositionInputs={false}>
    <Drawer.Content class="max-h-[90dvh] overflow-clip" onClosed={handleClosed}>
      <Drawer.Header class="text-left">
        <Drawer.Title class="pb-3 text-2xl font-bold"
          >{m.circles_add_members_title({ circleName: circleDisplayName })}</Drawer.Title
        >
      </Drawer.Header>

      <div class="min-w-0 overflow-y-auto overflow-x-hidden px-4 pb-4">
        {@render content(true)}
      </div>
      <Drawer.Footer class="px-4 pb-6 pt-2"> {@render inviteButton()} </Drawer.Footer>
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root open={!!slug && open} onOpenChange={handleOpenChange}>
    <Dialog.Content class="sm:max-w-lg" onClosed={handleClosed}>
      <Dialog.Header>
        <Dialog.Title class="pb-3 text-2xl font-bold"
          >{m.circles_add_members_title({ circleName: circleDisplayName })}</Dialog.Title
        >
      </Dialog.Header>

      {@render content(false)}
    </Dialog.Content>
  </Dialog.Root>
{/if}

{#snippet content(mobile: boolean)}
  <div class="flex min-w-0 flex-col gap-4 pt-1.5">
    <MemberSearchInput
      {selectedMembers}
      bind:search
      orgMembers={orgMembersQuery.current ?? []}
      loading={orgMembersLoading}
      {filteredResults}
      {matchingExistingMembers}
      onSelect={handleSelectMember}
      onConfirm={handleConfirm}
    />

    {#if !mobile}
      {@render inviteButton()}
    {/if}

    <ExistingMembersList
      slug={slug ?? ""}
      circleName={circleDisplayName}
      {existingMembers}
      loading={existingMembersLoading}
    />
  </div>
{/snippet}

{#snippet inviteButton()}
  <Button
    class="w-full bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
    disabled={isPending || selectedMembers.size === 0}
    onclick={handleConfirm}
  >
    {#if isPending}
      <LoaderCircle class="size-4 animate-spin" />
      {m.common_status_inviting()}
    {:else}
      {m.common_actions_invite()}
    {/if}
  </Button>
{/snippet}
