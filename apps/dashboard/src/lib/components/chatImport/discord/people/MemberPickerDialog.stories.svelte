<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { Array } from "effect";
  import { userEvent, within } from "storybook/test";
  import { STORY_WORKSPACE_MEMBERS } from "./discordPeopleStoryFixtures";
  import MemberPickerDialogStory from "./MemberPickerDialogStory.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Member picker",
    component: MemberPickerDialogStory,
  });

  const PHONE = { viewport: { value: "mobile2", isRotated: false } } as const;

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

<Story name="Loading" args={{ state: "loading" }} />

<Story name="Load failed" args={{ state: "error" }} />

<Story
  name="Nobody left"
  args={{ excludedMemberIds: Array.map(STORY_WORKSPACE_MEMBERS, (member) => member.id) }}
/>

<Story name="Phone drawer" globals={PHONE} />

<Story name="Phone search with no results" globals={PHONE} play={search("quarterly")} />
