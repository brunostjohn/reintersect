<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import type { CallEntryState } from "$lib/components/calls/callRecord";
  import type { DoorwayPerson } from "$lib/components/calls/preview/types";
  import type { RecordTarget } from "$lib/components/calls/stage/live";
  import type { CallMeta, CallProfile } from "$lib/components/calls/types";
  import type { DmCall, DmCallPartner } from "./types";
  import { createId } from "@paralleldrive/cuid2";
  import { m } from "@reintersect/copy/messages";
  import { userDisplayName } from "@reintersect/effect/clientUtils";
  import { Shimmer } from "@reintersect/ui";
  import { mutators } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { participantName } from "$lib/components/calls/block/callPeople";
  import { CallRouteController } from "$lib/components/calls/callRoute.svelte";
  import CallPreview from "$lib/components/calls/preview/CallPreview.svelte";
  import CallRouteShell from "$lib/components/calls/route/CallRouteShell.svelte";
  import JoinTransition from "$lib/components/calls/route/JoinTransition.svelte";
  import CallStage from "$lib/components/calls/stage/CallStage.svelte";
  import NoticeCard from "$lib/components/calls/stage/NoticeCard.svelte";
  import { useZero } from "$lib/components/zero";
  import { useCallsLiveFeature } from "$lib/hooks";
  import { wrapApollo } from "$lib/utils";

  interface Props {
    call: DmCall;
    partner: DmCallPartner;
    viewerMemberId: string | undefined;
    entry: CallEntryState | undefined;
  }

  const { call, partner, viewerMemberId, entry }: Props = $props();

  const callsLive = useCallsLiveFeature();
  const zero = useZero();

  const profiles = $derived(
    new Map(
      call.participants.flatMap((participant): [string, CallProfile][] =>
        participant.memberId !== null && participant.member
          ? [
              [
                participant.memberId,
                {
                  name: userDisplayName(participant.member.user),
                  image: wrapApollo(participant.member.user?.image) ?? null,
                  imageTransformedAt: participant.member.user?.imageTransformedAt ?? null,
                },
              ],
            ]
          : [],
      ),
    ),
  );
  const closed = $derived(call.status === "ended" || call.status === "cancelled");

  const controller = untrack(
    () =>
      new CallRouteController({
        partnerMemberId: partner.memberId,
        callId: call.id,
        entry,
        call: () => call,
        profiles: () => profiles,
        enterable: () => !closed,
      }),
  );
  const { session } = controller;

  const meta = $derived<CallMeta>({
    circleEmoji: "",
    circleName: "",
    conversationTitle: m.calls_dm_title({ name: partner.name }),
  });
  const people = $derived(
    call.participants
      .filter((participant) => participant.present)
      .map(
        (participant): DoorwayPerson => ({
          identity: participant.identity,
          name: participantName(participant),
          kind: participant.kind,
          memberId: participant.memberId,
          image: wrapApollo(participant.member?.user?.image) ?? null,
          imageTransformedAt: participant.member?.user?.imageTransformedAt ?? null,
        }),
      ),
  );
  const partnerPresent = $derived(
    call.participants.some(
      (participant) => participant.memberId === partner.memberId && participant.present,
    ),
  );
  const ringing = $derived(
    call.createdById === viewerMemberId && call.ringOutcome === null && !closed && !partnerPresent,
  );
  const pastDoorway = $derived(session.phase !== "preview" && session.phase !== "connecting");
  const live = $derived(session.room !== null && pastDoorway);
  const record = $derived<RecordTarget>({
    callId: call.id,
    postId: null,
    timelineOriginMs: call.timelineOriginMs,
    conversationCopy: { post: m.calls_dm_record_post(), posted: m.calls_dm_record_posted() },
    actions: { postToConversation: (node) => postQuote(node) },
  });

  const postQuote = async (node: JSONContent) => {
    const { client, server } = zero.mutate(
      mutators.message.create({
        content: { type: "doc", content: [node] },
        toMemberId: partner.memberId,
        id: createId(),
        createdAt: Date.now(),
        conversationId: createId(),
        reverseConversationId: createId(),
      }),
    );
    const optimistic = await client.catch(() => ({ type: "error" as const }));

    if (optimistic.type === "error") return false;

    const confirmed = await server.catch(() => ({ type: "error" as const }));

    return confirmed.type === "success";
  };
</script>

<CallRouteShell {controller}>
  <div class="relative h-full min-h-0 w-full">
    <JoinTransition {live} onStage={session.releasePreview}>
      {#snippet stage()}
        {#if session.room}
          <CallStage
            room={session.room}
            {meta}
            viewer="member"
            teamId={null}
            canEnd={call.status === "live"}
            bind:panelOpen={() => session.panelOpen, session.setPanelOpen}
            bind:panelTab={() => session.panelTab, session.setPanelTab}
            onLeave={() => void controller.leaveToConversation()}
            onEnd={controller.end}
            onRejoin={() => void controller.rejoin()}
            onShortcut={session.onShortcut}
            liveEnabled={callsLive.current}
            onRewindOpened={session.trackRewindOpened}
            onCatchUpShown={session.trackCatchUpShown}
            onCatchUpOpened={session.trackCatchUpOpened}
            {record}
            onRecordOpened={session.trackRecordOpened}
            onPoppedOut={session.trackPoppedOut}
            onCaptionsToggled={session.trackCaptionsToggled}
          />
        {/if}
      {/snippet}

      {#snippet doorway()}
        <CallPreview
          {meta}
          callTitle={call.title ?? null}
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
          scheduledFor={null}
          {closed}
          joining={session.phase !== "preview"}
          conversationPath={controller.conversationPath}
          onMediaChange={(choice) => void session.preview.update(choice)}
          onJoin={(choice) => void controller.join(choice)}
        />
      {/snippet}
    </JoinTransition>

    {#if ringing}
      <div class="pointer-events-none absolute inset-x-0 top-20 z-10 flex justify-center px-3">
        <NoticeCard class="pr-3">
          <Shimmer as="span">{m.calls_dm_ringing({ name: partner.name })}</Shimmer>
        </NoticeCard>
      </div>
    {/if}
  </div>
</CallRouteShell>
