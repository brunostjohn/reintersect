<script lang="ts">
  import type { RecapSummaryView } from "@reintersect/recap-svelte";
  import type { CallMirrorRecord } from "$lib/components/calls/callMirror";
  import type { CallSummaryOpenSource } from "./recapLinks";
  import { m } from "@reintersect/copy/messages";
  import { RecapDocument } from "@reintersect/recap-svelte";
  import { onMount } from "svelte";
  import { resolve } from "$app/paths";
  import { analytics } from "$lib/analytics";
  import { plainPostTitle } from "$lib/components/calls/callRecord";
  import { useZero } from "$lib/components/zero";
  import { useTitle } from "$lib/hooks";
  import { useAppShellContext } from "$lib/stores/appShell.svelte";
  import RecapBreadcrumbs from "./RecapBreadcrumbs.svelte";
  import { recapCrumb } from "./recapCrumb";
  import { recapFromMirror } from "./recapFromMirror";
  import { replaceViewParam } from "./recapLinks";

  const NO_CITE_TIMES: ReadonlyMap<number, number> = new Map();

  interface Props {
    teamSlug: string;
    postId: string;
    mirror: CallMirrorRecord;
    source: CallSummaryOpenSource | undefined;
    summaryView: RecapSummaryView;
  }

  const { teamSlug, postId, mirror, source, summaryView }: Props = $props();

  const z = useZero();
  const appShell = useAppShellContext();

  const conversationTitle = $derived(
    plainPostTitle(mirror.post?.title, mirror.post?.aiGeneratedTitle),
  );
  const call = $derived(
    recapFromMirror({ mirror, conversationTitle, memberId: z.context?.memberId }),
  );
  const workspace = $derived({
    name: mirror.originWorkspaceName,
    logo: null,
    logoSrcset: undefined,
  });
  const circleLabel = $derived(`${mirror.team?.emoji ?? ""} ${mirror.team?.name ?? ""}`.trim());
  const circleHref = $derived(resolve(`/circles/${teamSlug}`));
  const conversationHref = $derived(resolve(`/circles/${teamSlug}/conversation/${postId}`));

  useTitle((titleStore) => {
    titleStore.title = m.calls_recap_page_title({ title: call.title });
  });

  onMount(() => {
    if (source === undefined) return;

    analytics.capture("call_summary_opened", {
      call_id: mirror.originCallId,
      target_call_mirror_id: mirror.id,
      post_id: postId,
      target_circle_id: mirror.teamId,
      source,
    });
  });

  const changeView = (view: RecapSummaryView) => {
    replaceViewParam(view);

    if (view === "all") return;

    analytics.capture("call_recap_filtered", {
      call_id: mirror.originCallId,
      target_call_mirror_id: mirror.id,
      kind: view,
      recap_surface: "member",
    });
  };
</script>

<RecapDocument
  {call}
  citeTimes={NO_CITE_TIMES}
  {workspace}
  noun="meeting"
  view={summaryView}
  pageScroller={appShell.mainContent}
  onViewChange={changeView}
>
  {#snippet breadcrumbs()}
    <RecapBreadcrumbs
      circle={{ label: circleLabel, href: circleHref }}
      conversation={{ label: conversationTitle, href: conversationHref }}
      call={recapCrumb(call.startedAt, "meeting")}
    />
  {/snippet}

  {#snippet footer()}
    <p class="text-[13px] leading-5 text-muted-foreground [text-wrap:pretty]">
      {m.connect_calls_recap_hosted({ workspace: mirror.originWorkspaceName })}
    </p>
  {/snippet}
</RecapDocument>
