<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { userEvent, within } from "storybook/test";
  import { storyMember } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { STORY_WORKSPACE_MEMBERS } from "./discordPeopleStoryFixtures";
  import MemberPickerDialogStory from "./MemberPickerDialogStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Member picker",
    component: MemberPickerDialogStory,
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

  const CROWD = Array.makeBy(200, (index) =>
    storyMember({
      id: `m-crowd-${index}`,
      firstName: "Teammate",
      lastName: `${index + 1}`,
      email: `teammate.${index + 1}@hopperlabs.dev`,
      joinedDaysAgo: index,
    }),
  );

  const CROWD_PAIRED = Array.makeBy(40, (index) => `m-crowd-${index * 5}`);

  const search =
    (query: string) =>
    async ({ canvasElement }: { canvasElement: HTMLElement }) => {
      const body = within(canvasElement.ownerDocument.body);

      await userEvent.type(await body.findByRole("searchbox"), query);
    };
</script>

<Story name="Populated" />

<Story name="Search narrowed" play={search("jo")} />

<Story name="Search with no results" play={search("quarterly")} />

<Story
  name="Crowded workspace, pages as you scroll"
  args={{ members: CROWD, excludedMemberIds: CROWD_PAIRED }}
/>

<Story name="Loading" args={{ state: "loading" }} />

<Story name="Load failed" args={{ state: "error" }} />

<Story
  name="Nobody left"
  args={{ excludedMemberIds: Array.map(STORY_WORKSPACE_MEMBERS, (member) => member.id) }}
/>

<Story name="Phone drawer" globals={PHONE} />

<Story name="Phone search with no results" globals={PHONE} play={search("quarterly")} />
