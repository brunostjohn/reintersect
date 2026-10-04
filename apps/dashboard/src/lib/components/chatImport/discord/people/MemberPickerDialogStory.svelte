<script lang="ts">
  import type { MemberMatch } from "$lib/components/chatImport/people/types";
  import type { MemberPickerTarget, PickableMember } from "./types";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { HashSet } from "effect";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { STORY_WORKSPACE_MEMBERS } from "./discordPeopleStoryFixtures";
  import MemberPickerDialog from "./MemberPickerDialog.svelte";

  type StoryMembersState = "loading" | "error" | "populated";

  interface Props {
    target?: MemberPickerTarget;
    members?: readonly PickableMember[];
    state?: StoryMembersState;
    excludedMemberIds?: readonly string[];
    onPick?: (member: MemberMatch) => void;
    onClose?: () => void;
  }

  const {
    target = { name: "Alan Turing" },
    members = STORY_WORKSPACE_MEMBERS,
    state = "populated",
    excludedMemberIds = ["m-ada"],
    onPick = () => undefined,
    onClose = () => undefined,
  }: Props = $props();

  const membersView = () => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return { current: members, details: COMPLETE };
  };

  setStoryZero((queryName) =>
    queryName === "orgs.orgMembers" ? membersView() : { current: undefined, details: COMPLETE },
  );
  setIsPhoneContext();
</script>

<MemberPickerDialog
  {target}
  excludedMemberIds={HashSet.fromIterable(excludedMemberIds)}
  {onPick}
  {onClose}
/>
