<script lang="ts">
  import type { MemberMatch } from "$lib/components/chatImport/people/types";
  import type { StoryWorkspaceMember } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import type { MemberPickerTarget } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { Array, HashSet } from "effect";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import {
    storyMember,
    workspaceMemberList,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import MemberPickerDialog from "./MemberPickerDialog.svelte";

  type StoryMembersState = "loading" | "error" | "populated";

  interface Props {
    target?: MemberPickerTarget;
    members?: ReadonlyArray<StoryWorkspaceMember>;
    state?: StoryMembersState;
    excludedMemberIds?: readonly string[];
    onPick?: (member: MemberMatch) => void;
    onClose?: () => void;
  }

  const PICKER_NAMES = [
    ["ada", "Ada", "Lovelace"],
    ["alan", "Alan", "Turing"],
    ["grace", "Grace", "Brewster Hopper"],
    ["joan", "Joan", "Clarke"],
    ["margaret", "Margaret", "Hamilton"],
    ["tim", "Tim", "Berners-Lee"],
  ] as const;

  const PICKER_MEMBERS = Array.map(PICKER_NAMES, ([id, firstName, lastName], index) =>
    storyMember({
      id: `m-${id}`,
      firstName,
      lastName,
      email: `${id}@hopperlabs.dev`,
      joinedDaysAgo: 3 + index * 20,
    }),
  );

  const {
    target = { name: "Alan Turing" },
    members = PICKER_MEMBERS,
    state = "populated",
    excludedMemberIds = ["m-ada"],
    onPick = () => undefined,
    onClose = () => undefined,
  }: Props = $props();

  const memberList = $derived(workspaceMemberList(state === "populated" ? members : state));

  setStoryZero((queryName, args) => {
    if (queryName === "orgs.memberPage") return memberList.page(args);
    if (queryName === "orgs.memberRow") return memberList.single(args);

    return { current: undefined, details: COMPLETE };
  });
  setIsPhoneContext();
</script>

<MemberPickerDialog
  {target}
  excludedMemberIds={HashSet.fromIterable(excludedMemberIds)}
  {onPick}
  {onClose}
/>
