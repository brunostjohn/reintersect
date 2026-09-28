<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_SLACK_TEAM_ICON as ICON } from "$lib/components/slackImport/story/slackStoryFixtures";
  import { STORY_ORG_ID as ORG } from "$lib/story/fakeBackend/slackRows";
  import SlackWorkspaceMark from "./SlackWorkspaceMark.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Slack workspace mark",
    component: SlackWorkspaceMark,
  });
</script>

<Story asChild name="Icon">
  <SlackWorkspaceMark organizationId={ORG} teamName="Acme" teamIconUrl={ICON} />
</Story>

<Story asChild name="No icon yet">
  <SlackWorkspaceMark organizationId={ORG} teamName="Acme" teamIconUrl={null} />
</Story>

<Story asChild name="Broken icon">
  <SlackWorkspaceMark
    organizationId={ORG}
    teamName="Acme"
    teamIconUrl="https://example.invalid/missing.png"
  />
</Story>

<Story asChild name="Loading workspace">
  <SlackWorkspaceMark organizationId={null} teamName={null} teamIconUrl={null} />
</Story>
