<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { Snippet } from "svelte";
  import type { SvelteMap } from "svelte/reactivity";
  import type { InviteEmailChipsStore } from "$lib/components/ui/settings/parts/organisation/membersTable/useInviteEmailChips.svelte";
  import { m } from "@reintersect/copy/messages";
  import { Label, Textarea } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { Debounced } from "runed";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import MemberSearchInput from "$lib/components/teams/addMembersDialog/MemberSearchInput.svelte";
  import InviteEmailChip from "$lib/components/ui/settings/parts/organisation/membersTable/InviteEmailChip.svelte";
  import { useZeroQuery } from "$lib/components/zero";

  const EMAIL_SEPARATOR_KEYS = new Set([",", " ", "Enter", "Tab"]);

  type OrgMember = QueryResultType<typeof queries.orgs.orgMembers>[number];

  interface StagedMember {
    memberId: string;
    user: NonNullable<OrgMember["user"]>;
  }

  interface Props {
    teamSlug: string;
    active: boolean;
    selectedMembers: SvelteMap<string, StagedMember>;
    chips: InviteEmailChipsStore;
    emailInput: string;
    history?: Snippet;
  }

  let {
    teamSlug,
    active,
    selectedMembers,
    chips,
    emailInput = $bindable(),
    history,
  }: Props = $props();

  const auth = useAuthContext();
  const id = $props.id();

  let search = $state("");
  const searchValue = new Debounced(() => search, 50);

  const circleMembersQuery = useZeroQuery(() =>
    active ? queries.circles.members({ circleSlug: teamSlug, searchValue: undefined }) : undefined,
  );
  const orgMembersQuery = useZeroQuery(
    () => (active ? queries.orgs.orgMembers({ search: undefined }) : undefined),
    { ttl: "1m" },
  );

  const circleMemberIds = $derived(
    new Set((circleMembersQuery.current ?? []).map(({ memberId }) => memberId)),
  );
  const candidates = $derived(
    (orgMembersQuery.current ?? []).filter(
      (member) => member.user && member.id !== auth.memberId && circleMemberIds.has(member.id),
    ),
  );
  const loading = $derived(circleMembersQuery.loading || orgMembersQuery.loading);

  const filteredResults = $derived.by(() => {
    const terms = searchValue.current.trim().toLowerCase().split(/\s+/u).filter(Boolean);

    return candidates.filter((member) => {
      if (selectedMembers.has(member.id)) return false;

      const name = member.user?.name.toLowerCase() ?? "";
      const email = member.user?.email?.toLowerCase() ?? "";

      return terms.every((term) => name.includes(term) || email.includes(term));
    });
  });

  const selectMember = (member: OrgMember) => {
    if (!member.user) return;

    selectedMembers.set(member.id, { memberId: member.id, user: member.user });
    search = "";
  };

  const stageEmails = (event: KeyboardEvent) => {
    if (event.key === "Backspace" && emailInput === "") {
      chips.selectLastChip();
      return;
    }

    if (event.key === "Enter") event.preventDefault();
    if (!EMAIL_SEPARATOR_KEYS.has(event.key) || emailInput.trim() === "") return;

    event.preventDefault();
    if (chips.stageTokens(emailInput)) emailInput = "";
  };

  const stageOnBlur = () => {
    if (emailInput.trim() !== "" && chips.stageTokens(emailInput)) emailInput = "";
  };
</script>

<div class="flex flex-col gap-1.5">
  <Label class="text-xs font-medium text-muted-foreground">
    {m.calls_schedule_members_label()}
  </Label>
  <MemberSearchInput
    {selectedMembers}
    bind:search
    orgMembers={candidates}
    {loading}
    {filteredResults}
    matchingExistingMembers={[]}
    onSelect={selectMember}
    onConfirm={() => undefined}
    class="md:min-h-10"
  />
</div>

<div class="flex flex-col gap-1.5">
  <Label for="{id}-emails" class="text-xs font-medium text-muted-foreground">
    {m.calls_schedule_emails_label()}
  </Label>
  <div
    class="flex w-full flex-wrap items-center gap-1.5 rounded-md border md:min-h-10 bg-transparent px-3 py-2 ring-offset-background focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2"
  >
    {#each chips.chips as chip (`${chip.status}:${chip.email}`)}
      <InviteEmailChip
        {chip}
        selected={chips.selectedChip?.email === chip.email}
        onRemove={chips.removeChip}
        class="md:py-px"
      />
    {/each}
    <Textarea
      id="{id}-emails"
      bind:value={emailInput}
      rows={1}
      placeholder={chips.chips.length === 0 ? "name@example.com" : ""}
      class="h-6 min-h-0 min-w-[120px] flex-1 resize-none border-0 bg-transparent p-0 leading-6 shadow-none focus-visible:ring-0 focus-visible:ring-offset-0 md:h-5 md:leading-5"
      onkeydown={stageEmails}
      onblur={stageOnBlur}
      oninput={chips.clearInteractionState}
    />
  </div>
  {@render history?.()}
  <p class="text-xs text-muted-foreground">{m.calls_schedule_emails_note()}</p>
</div>
