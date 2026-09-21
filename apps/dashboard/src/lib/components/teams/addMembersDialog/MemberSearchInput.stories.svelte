<script module lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { SvelteMap } from "svelte/reactivity";
  import AddMembersDialogStoryProvider from "./AddMembersDialogStoryProvider.svelte";
  import MemberSearchInput from "./MemberSearchInput.svelte";

  type OrgMember = QueryResultType<
    typeof import("@reintersect/zero").queries.orgs.orgMembers
  >[number];
  type CircleMember = QueryResultType<
    typeof import("@reintersect/zero").queries.circles.members
  >[number];
  type StagedMember = {
    memberId: string;
    user: NonNullable<OrgMember["user"]>;
  };

  const { Story } = defineMeta({
    title: "Dashboard/Teams/Member search",
    component: MemberSearchInput,
    parameters: { layout: "centered" },
  });

  const user = (id: string, firstName: string, lastName: string) =>
    ({
      id: `user-${id}`,
      firstName,
      lastName,
      name: `${firstName} ${lastName}`,
      email: `${id}@example.com`,
      image: null,
    }) as NonNullable<OrgMember["user"]>;
  const members = [
    { id: "member-fabia", userId: "user-fabia", user: user("fabia", "Fabia", "Becaus") },
    { id: "member-bruno", userId: "user-bruno", user: user("bruno", "Bruno", "St John") },
  ] as OrgMember[];
  const existingMembers = [] as CircleMember[];
</script>

<script lang="ts">
  const staged = new SvelteMap<string, StagedMember>();
  let search = $state("br");
  const filteredResults = $derived(
    members.filter(
      ({ id, user }) =>
        !staged.has(id) &&
        (user?.name.toLowerCase().includes(search.trim().toLowerCase()) ?? false),
    ),
  );

  const handleSelect = (member: OrgMember) => {
    if (!member.user) return;

    staged.set(member.id, { memberId: member.id, user: member.user });
    search = "";
  };
</script>

<Story asChild name="Search results">
  <AddMembersDialogStoryProvider open={false}>
    <MemberSearchInput
      selectedMembers={staged}
      bind:search
      orgMembers={members}
      loading={false}
      {filteredResults}
      matchingExistingMembers={existingMembers}
      onSelect={handleSelect}
      onConfirm={() => undefined}
    />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Loading">
  <AddMembersDialogStoryProvider>
    <MemberSearchInput
      selectedMembers={staged}
      search="br"
      orgMembers={[]}
      loading
      filteredResults={[]}
      matchingExistingMembers={[]}
      onSelect={handleSelect}
      onConfirm={() => undefined}
    />
  </AddMembersDialogStoryProvider>
</Story>

<Story asChild name="Empty">
  <AddMembersDialogStoryProvider>
    <MemberSearchInput
      selectedMembers={staged}
      search="br"
      orgMembers={[]}
      loading={false}
      filteredResults={[]}
      matchingExistingMembers={[]}
      onSelect={handleSelect}
      onConfirm={() => undefined}
    />
  </AddMembersDialogStoryProvider>
</Story>
