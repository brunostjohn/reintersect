<script module lang="ts">
  import type { CallProfile } from "$lib/components/calls/types";

  const NO_PROFILES: ReadonlyMap<string, CallProfile> = new Map();
</script>

<script lang="ts">
  import type { QueryResultType } from "@reintersect/database/zero";
  import type { queries } from "@reintersect/zero";
  import type { CallMirrorRecord } from "$lib/components/calls/callMirror";
  import type { CallEntryState } from "$lib/components/calls/callRecord";
  import type { CallMeta } from "$lib/components/calls/types";
  import { m } from "@reintersect/copy/messages";
  import { untrack } from "svelte";
  import {
    mirrorPeople,
    presentMirrorPeople,
    toMirrorDoorwayPerson,
  } from "$lib/components/calls/callMirror";
  import { plainPostTitle } from "$lib/components/calls/callRecord";
  import { CallRouteController } from "$lib/components/calls/callRoute.svelte";
  import { provideGuestRichContent } from "$lib/components/calls/guest/guestCustomEmojiAdapter.svelte";
  import CallPreview from "$lib/components/calls/preview/CallPreview.svelte";
  import { createConnectedCallApi } from "$lib/components/calls/room/connectedCallApi";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import { useCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import CallRouteShell from "./CallRouteShell.svelte";
  import JoinTransition from "./JoinTransition.svelte";

  type Post = NonNullable<QueryResultType<typeof queries.posts.thisPost>>;

  interface Props {
    post: Post;
    mirror: CallMirrorRecord;
    teamSlug: string;
    entry: CallEntryState | undefined;
    detached: boolean;
  }

  const { post, mirror, teamSlug, entry, detached }: Props = $props();

  const circleWritable = useCircleWritable();

  const closed = $derived(mirror.status === "ended" || mirror.status === "cancelled");
  const enterable = $derived(!(closed || detached) && circleWritable.current);

  const controller = untrack(
    () =>
      new CallRouteController({
        teamSlug,
        postId: post.id,
        callId: mirror.originCallId,
        entry,
        call: () => ({
          teamId: mirror.teamId,
          scheduledFor: mirror.scheduledFor,
          startedAt: mirror.startedAt,
          timelineOriginMs: null,
        }),
        profiles: () => NO_PROFILES,
        enterable: () => enterable,
        api: createConnectedCallApi({ mirrorId: mirror.id }),
        participantKind: "external",
        memberWorkspace: () => mirror.originWorkspaceName,
      }),
  );
  const { session } = controller;

  provideGuestRichContent(() => session.room?.chat ?? []);

  const meta = $derived<CallMeta>({
    circleEmoji: post.team?.emoji ?? "",
    circleName: post.team?.name ?? "",
    conversationTitle: plainPostTitle(post.title, post.aiGeneratedTitle),
  });
  const people = $derived(presentMirrorPeople(mirrorPeople(mirror)).map(toMirrorDoorwayPerson));
  const pastDoorway = $derived(session.phase !== "preview" && session.phase !== "connecting");
  const live = $derived(session.room !== null && pastDoorway);
</script>

{#snippet detachedNotice()}
  <NoticeCard class="pr-3">{m.connect_calls_doorway_detached()}</NoticeCard>
{/snippet}

<CallRouteShell {controller}>
  <JoinTransition {live} onStage={session.releasePreview}>
    {#snippet stage()}
      {#if session.room}
        <CallStage
          room={session.room}
          {meta}
          viewer="external"
          canEnd={false}
          bind:panelOpen={() => session.panelOpen, session.setPanelOpen}
          bind:panelTab={() => session.panelTab, session.setPanelTab}
          onLeave={() => void controller.leaveToConversation()}
          onEnd={controller.end}
          onRejoin={() => void controller.rejoin()}
          onShortcut={session.onShortcut}
          onPoppedOut={session.trackPoppedOut}
        />
      {/if}
    {/snippet}

    {#snippet doorway()}
      <CallPreview
        {meta}
        callTitle={mirror.title ?? null}
        joinFailed={controller.joinFailed}
        {people}
        presentCount={people.length}
        media={{
          choice: session.preview.choice,
          devices: session.preview.devices,
          stream: session.preview.stream,
          speakerSelect: session.speakerSelect,
          permissionDenied: session.preview.permissionDenied,
        }}
        scheduledFor={mirror.status === "scheduled" ? mirror.scheduledFor : null}
        {closed}
        joining={session.phase !== "preview"}
        conversationPath={controller.conversationPath}
        onMediaChange={(choice) => void session.preview.update(choice)}
        onJoin={enterable ? (choice) => void controller.join(choice) : undefined}
        aside={detached ? detachedNotice : undefined}
      />
    {/snippet}
  </JoinTransition>
</CallRouteShell>
