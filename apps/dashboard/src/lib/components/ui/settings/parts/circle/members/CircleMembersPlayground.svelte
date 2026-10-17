<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    StoryCircleMember,
    StoryRows,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import SettingsListPlayground from "$lib/components/ui/settings/parts/list/SettingsListPlayground.svelte";
  import {
    circleMemberList,
    STORY_CIRCLE_ID,
    STORY_ME,
    STORY_MEMBERS,
    STORY_OWNER,
    settledView,
  } from "$lib/components/ui/settings/parts/members/membersStoryZero";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";

  interface Props {
    children: Snippet;
    rows?: StoryRows<StoryCircleMember>;
    visibility?: "public" | "private";
    myRole?: "owner" | "admin" | "member";
    params?: Readonly<Record<string, string>>;
  }

  const {
    children,
    rows = "loading",
    visibility = "private",
    myRole = "admin",
    params,
  }: Props = $props();

  const ONLINE = ["member-story", "member-marcus", "member-theo"];

  const list = $derived(circleMemberList(rows));
  const circle = $derived({
    id: STORY_CIRCLE_ID,
    slug: "design",
    name: "Design",
    emoji: "🎨",
    orgId: STORY_ZERO_SESSION.orgId,
    visibility,
    joinPolicy: "open",
    kind: "chat",
    external: false,
  });
  const membership = $derived({
    id: `team-member-${STORY_ZERO_SESSION.memberId}`,
    memberId: STORY_ZERO_SESSION.memberId,
    teamId: STORY_CIRCLE_ID,
    role: myRole,
    joinedAt: Date.now() - 280 * 24 * 60 * 60 * 1000,
    disabled: false,
  });

  const viewFor = (queryName: string | undefined, args: unknown) => {
    if (queryName === "circles.findBySlug") return settledView([], circle);
    if (queryName === "circles.meMember") return settledView([], membership);
    if (queryName === "people.meMember") return settledView([], STORY_ME);
    if (queryName === "people.memberStatuses") {
      return settledView([], [STORY_ME, STORY_OWNER, ...STORY_MEMBERS]);
    }
    if (queryName === "circles.memberPage") return list.page(args);
    if (queryName === "circles.memberRow") return list.single(args);

    return undefined;
  };
</script>

<SettingsListPlayground {viewFor} {params} onlineMemberIds={ONLINE}>
  {@render children()}
</SettingsListPlayground>
