<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { CallMirror, CallMirrorRecord } from "$lib/components/calls/callMirror";
  import { setMentionAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import CallStoryFrame from "$lib/components/calls/stories/CallStoryFrame.svelte";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import ConnectedCallView from "./ConnectedCallView.svelte";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  interface Props {
    mirror: CallMirror;
    detached?: boolean;
    writable?: boolean;
    light?: boolean;
  }

  const { mirror, detached = false, writable = true, light = false }: Props = $props();

  const STORY_TEAM = { id: "team-1", slug: "partners", emoji: "🤝", name: "Rocicorp partners" };

  const STORY_POST = {
    id: "post-1",
    teamId: STORY_TEAM.id,
    title: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Pricing for partners" }] }],
    },
    team: STORY_TEAM,
  } as unknown as Post;

  const record = $derived({
    ...mirror,
    post: STORY_POST,
    team: STORY_TEAM,
  } as unknown as CallMirrorRecord);

  setIsPhoneContext();
  setCallsStoryZero({});
  setSendKeyPreferencesContext("user-story");
  setMentionAdapter({ search: () => Promise.resolve([]) });
  provideCircleWritable(() => writable);
</script>

<CallStoryFrame class={light ? "h-dvh" : "dark h-dvh"}>
  <ConnectedCallView
    post={STORY_POST}
    mirror={record}
    teamSlug={STORY_TEAM.slug}
    entry={undefined}
    {detached}
  />
</CallStoryFrame>
