<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { STORY_SLACK_TEAM_ICON } from "$lib/components/slackImport/story/slackStoryFixtures";
  import { STORY_ORG_ID } from "$lib/story/fakeBackend/slackRows";
  import ConnectPanel from "./ConnectPanel.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack import/Connect panel",
    component: ConnectPanel,
  });
</script>

<script lang="ts">
  const noop = () => undefined;
</script>

{#snippet dropZone(importId: string)}
  <div
    class="rounded-xl border border-dashed border-border/70 p-6 text-center text-[13px] text-muted-foreground"
    data-import-id={importId}
  >
    Drop your Slack export here
  </div>
{/snippet}

<Story asChild name="Idle">
  <div class="w-[560px]">
    <ConnectPanel view={{ kind: "idle" }} onUploadInstead={noop} onConnectInstead={noop} />
  </div>
</Story>

<Story asChild name="Redirecting">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "redirecting" }}
      busy
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Migrating workspace">
  <div class="w-[560px]">
    <ConnectPanel
      view={{
        kind: "working",
        organizationId: null,
        teamName: null,
        teamIconUrl: null,
        channelCount: 0,
        personCount: 0,
        proposalStatus: "idle",
        source: "oauth",
        activitySwept: false,
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Migrating with counts">
  <div class="w-[560px]">
    <ConnectPanel
      view={{
        kind: "working",
        organizationId: STORY_ORG_ID,
        teamName: "Acme",
        teamIconUrl: STORY_SLACK_TEAM_ICON,
        channelCount: 42,
        personCount: 0,
        proposalStatus: "idle",
        source: "oauth",
        activitySwept: false,
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Failed">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "failed", failure: "failed" }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Denied">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "failed", failure: "denied" }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Export">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "export", importId: "import-story" }}
      onUploadInstead={noop}
      onConnectInstead={noop}
      exportZone={dropZone}
    />
  </div>
</Story>

<Story asChild name="Connected">
  <div class="w-[560px]">
    <ConnectPanel
      view={{
        kind: "connected",
        organizationId: STORY_ORG_ID,
        teamName: "Acme",
        teamIconUrl: STORY_SLACK_TEAM_ICON,
      }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Scope missing">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "failed", failure: "scopeMissing" }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Connected without an icon">
  <div class="w-[560px]">
    <ConnectPanel
      view={{ kind: "connected", organizationId: STORY_ORG_ID, teamName: "Acme", teamIconUrl: null }}
      onUploadInstead={noop}
      onConnectInstead={noop}
    />
  </div>
</Story>

<Story asChild name="Phone width">
  <div class="w-[343px]">
    <ConnectPanel view={{ kind: "idle" }} onUploadInstead={noop} onConnectInstead={noop} />
  </div>
</Story>
