<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    StoryInvite,
    StoryRows,
    StoryWorkspaceMember,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import SettingsListPlayground from "$lib/components/ui/settings/parts/list/SettingsListPlayground.svelte";
  import {
    inviteList,
    STORY_ME,
    settledView,
    workspaceMemberList,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";

  interface Props {
    children: Snippet;
    members?: StoryRows<StoryWorkspaceMember>;
    invites?: StoryRows<StoryInvite>;
    params?: Readonly<Record<string, string>>;
  }

  const { children, members = "loading", invites = [], params }: Props = $props();

  const memberList = $derived(workspaceMemberList(members));
  const invitationList = $derived(inviteList(invites));
  const ONLINE = ["member-story", "member-marcus", "member-priya"];

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "orgs.memberPage") return memberList.page(args);
    if (queryName === "orgs.memberRow") return memberList.single(args);
    if (queryName === "orgs.invitationPage") return invitationList.page(args);
    if (queryName === "orgs.invitationRow") return invitationList.single(args);
    if (queryName === "orgs.pendingInvitations") return settledView(invites, invites);
    if (queryName === "people.meMember") return settledView(members, STORY_ME);

    return undefined;
  };
</script>

<SettingsListPlayground {viewFor} {params} onlineMemberIds={ONLINE}>
  {@render children()}
</SettingsListPlayground>
