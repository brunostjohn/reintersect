<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { mutators, queries } from "@reintersect/backend/zero";
  import { Button, Dialog } from "@reintersect/ui";
  import { Debounced } from "runed";
  import { SvelteMap } from "svelte/reactivity";
  import { addMembersDialogState } from "$lib/components/teams/addMembersDialogState.svelte";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import { standardErrorHandler, standardErrorHandlerFactory } from "$lib/utils";
  import ExistingMembersList from "./ExistingMembersList.svelte";
  import MemberSearchInput from "./MemberSearchInput.svelte";

  interface StagedMember {
    memberId: string;
    firstName: string;
    lastName: string;
  }

  const slug = $derived(addMembersDialogState.slug);
  const open = $derived(addMembersDialogState.open);

  let search = $state("");
  const searchValue = new Debounced(() => search, 50);
  const selectedMembers = new SvelteMap<string, StagedMember>();

  const z = useZero();

  const thisCircleQuery = useZeroQuery(() =>
    slug ? queries.circles.thisCircle({ circleSlug: slug }) : undefined,
  );

  const orgMembersQuery = useZeroQuery(() => queries.orgs.orgMembers({ search: undefined }));

  const existingMembersQuery = useZeroQuery(() =>
    slug ? queries.circles.members({ circleSlug: slug, searchValue: undefined }) : undefined,
  );

  const circleDisplayName = $derived(
    `${thisCircleQuery.current?.emoji ?? ""} ${thisCircleQuery.current?.name ?? slug}`,
  );

  const existingMembers = $derived(
    existingMembersQuery.current?.filter((tm) => tm.member?.user) ?? [],
  );

  const filteredResults = $derived.by(() => {
    const allMembers = orgMembersQuery.current;
    if (!allMembers) return [];
    const terms = searchValue.current?.trim().toLowerCase().split(/\s+/).filter(Boolean) ?? [];
    if (search.trim() && terms.length === 0) return [];
    return allMembers.filter((m) => {
      if (!m.user || selectedMembers.has(m.id)) return false;
      if (existingMembers.some((tm) => tm.member?.userId === m.userId)) return false;
      if (terms.length === 0) return true;
      const name = m.user.name.toLowerCase();
      const email = m.user.email?.toLowerCase() ?? "";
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
    selectedMembers.set(member.id, {
      memberId: member.id,
      firstName: member.user?.firstName ?? "",
      lastName: member.user?.lastName ?? "",
    });
    search = "";
  };

  const handleConfirm = async () => {
    if (!slug || selectedMembers.size === 0) return;
    isPending = true;

    const members = [...selectedMembers.values()].map(({ memberId }) => ({
      memberId,
      role: "member" as const,
    }));

    const { client, server } = z.mutate(mutators.teamMember.batchAdd({ slug, members }));
    server.catch(standardErrorHandlerFactory("Failed to add members"));
    try {
      await client;
    } catch (error) {
      standardErrorHandler("Failed to add members", error);
    }

    handleOpenChange(false);
  };

  const resetState = () => {
    search = "";
    selectedMembers.clear();
    isPending = false;
  };

  const handleOpenChange = (value: boolean) => {
    if (!value) {
      resetState();
      addMembersDialogState.open = false;
    }
  };
</script>

<Dialog.Root open={!!slug && open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title class="pb-3 text-2xl font-bold"
        >Add people to {circleDisplayName}.</Dialog.Title
      >
    </Dialog.Header>

    <MemberSearchInput
      {selectedMembers}
      bind:search
      {filteredResults}
      {matchingExistingMembers}
      onSelect={handleSelectMember}
      onConfirm={handleConfirm}
    />

    <Button
      class="w-full"
      disabled={isPending || selectedMembers.size === 0}
      onclick={handleConfirm}
    >
      {#if isPending}
        <LoaderCircle class="size-4 animate-spin" />
        Inviting...
      {:else}
        Invite
      {/if}
    </Button>

    <ExistingMembersList slug={slug ?? ""} circleName={circleDisplayName} {existingMembers} />
  </Dialog.Content>
</Dialog.Root>
