<script lang="ts">
  import type { CallMirror, CallMirrorRecord } from "$lib/components/calls/callMirror";
  import type { CallSummaryOpenSource } from "./recapLinks";
  import { setIsPhoneContext } from "@reintersect/ui";
  import { setCallsStoryZero } from "$lib/components/calls/block/storyCalls";
  import { setAppShellContext } from "$lib/stores/appShell.svelte";
  import ConnectedRecap from "./ConnectedRecap.svelte";

  interface Props {
    mirror: CallMirror;
    source?: CallSummaryOpenSource;
  }

  const { mirror, source }: Props = $props();

  const STORY_POST = {
    id: "post-1",
    title: {
      type: "doc",
      content: [{ type: "paragraph", content: [{ type: "text", text: "Pricing for partners" }] }],
    },
  };

  const STORY_TEAM = { id: "team-1", slug: "partners", emoji: "🤝", name: "Rocicorp" };

  const record = $derived({
    ...mirror,
    post: STORY_POST,
    team: STORY_TEAM,
  } as unknown as CallMirrorRecord);

  setIsPhoneContext();
  setCallsStoryZero({});
  setAppShellContext();
</script>

<ConnectedRecap
  teamSlug="partners"
  postId={record.postId}
  mirror={record}
  {source}
  summaryView="all"
/>
