<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_SLACK_TEAM_ICON as ICON } from "$lib/components/slackImport/story/slackStoryFixtures";
  import { STORY_ORG_ID as ORG } from "$lib/story/fakeBackend/slackRows";
  import SnapshotWorking from "./SnapshotWorking.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Snapshot working",
    component: SnapshotWorking,
  });
</script>

<Story asChild name="Starting">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={null}
      teamName={null}
      teamIconUrl={null}
      channelCount={0}
      personCount={0}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Team known, icon pending">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={null}
      channelCount={0}
      personCount={0}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Team icon known">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={0}
      personCount={0}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Channels done">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={0}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="People done">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Recent activity checked">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="idle"
      source="oauth"
      activitySwept
    />
  </div>
</Story>

<Story asChild name="Proposing circles">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="running"
      source="oauth"
      activitySwept
    />
  </div>
</Story>

<Story asChild name="Circles ready">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="completed"
      source="oauth"
      activitySwept
    />
  </div>
</Story>

<Story asChild name="Export, people done">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="idle"
      source="export"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Export, proposing circles">
  <div class="w-[560px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme"
      teamIconUrl={ICON}
      channelCount={14}
      personCount={6}
      proposalStatus="running"
      source="export"
      activitySwept={false}
    />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <SnapshotWorking
      organizationId={ORG}
      teamName="Acme Corporation International Holdings"
      teamIconUrl={null}
      channelCount={1}
      personCount={0}
      proposalStatus="idle"
      source="oauth"
      activitySwept={false}
    />
  </div>
</Story>
