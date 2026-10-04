<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_JOIN_TOKEN } from "./discordPeopleStoryFixtures";
  import JoinLink from "./JoinLink.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Discord import/Join link",
    component: JoinLink,
  });

  const JOIN_URL = `https://app.reintersect.com/auth/join/${STORY_JOIN_TOKEN}`;
</script>

<Story asChild name="Default">
  <div class="w-[600px]"><JoinLink url={JOIN_URL} /></div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]"><JoinLink url={JOIN_URL} /></div>
</Story>
