<script module lang="ts">
  import type { CallRsvpResponse } from "$lib/components/calls/callRecord";
  import { m } from "@reintersect/copy/messages";
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, userEvent, within } from "storybook/test";
  import CircleWritableStoryFrame from "$lib/components/connect/CircleWritableStoryFrame.svelte";
  import AvatarDataStoryProvider from "$storybook/AvatarDataStoryProvider.svelte";
  import CallsBlockPlayground from "./CallsBlockPlayground.svelte";
  import {
    callParticipantFixture,
    callStateFixtures,
    STORY_VIEWER_MEMBER_ID,
  } from "./callFixtures";

  const storyNow = Date.now();
  const fixtures = callStateFixtures(storyNow);
  const TOPIC = "on the pricing page now";

  const CROWD = [
    "Ada",
    "Sam",
    "Noor",
    "Lena",
    "Priya",
    "Tom",
    "Maya",
    "Omar",
    "Iris",
    "Theo",
    "June",
    "Ravi",
    "Zoe",
    "Hugo",
    "Kai",
  ];

  const endedWith = (joined: number) => ({
    ...fixtures.ended_summary,
    id: `call-joined-${joined}`,
    title: "Rollout go/no-go",
    participants: CROWD.slice(0, joined).map((firstName) => callParticipantFixture({ firstName })),
  });

  const answered = (rsvp: CallRsvpResponse | null) => ({
    ...fixtures.scheduled,
    participants: fixtures.scheduled.participants.map((participant) =>
      participant.memberId === STORY_VIEWER_MEMBER_ID ? { ...participant, rsvp } : participant,
    ),
  });

  const roomVoice = (voiceIndex: number) =>
    callParticipantFixture({
      firstName: `voice-${voiceIndex}`,
      kind: "voice",
      identity: `voice:participant-ada:${voiceIndex}`,
      memberId: null,
      member: undefined,
      voiceIndex: voiceIndex + 6,
      deviceParticipantId: "participant-ada",
    });

  const liveRoom = {
    ...fixtures.live,
    id: "call-live-room",
    participants: [
      callParticipantFixture({ firstName: "Ada", present: true, roomDevice: true }),
      callParticipantFixture({ firstName: "Sam", present: true }),
      roomVoice(0),
      roomVoice(1),
      roomVoice(2),
    ],
  };

  const movedAskedAgain = {
    ...fixtures.scheduled,
    scheduleSequence: 1,
    participants: fixtures.scheduled.participants.map((participant) => ({
      ...participant,
      rsvp: null,
    })),
    invites: fixtures.scheduled.invites.map((invite) => ({ ...invite, rsvp: null })),
  };

  const recapDeletedBy = (recapDeletedById: string) => ({
    ...fixtures.ended_recap_deleted,
    recapDeletedById,
  });

  const CIRCLE_ADMIN = {
    id: "member-admin",
    user: { id: "user-admin", firstName: "Priya", lastName: "Shah", name: "Priya Shah" },
  };

  const openCardMenu = async () => {
    await userEvent.click(within(document.body).getByRole("button", { name: "Meeting actions" }));
  };

  const manyDeclined = {
    ...fixtures.scheduled,
    participants: fixtures.scheduled.participants.map((participant) =>
      participant.memberId === STORY_VIEWER_MEMBER_ID
        ? participant
        : { ...participant, rsvp: "declined" as const },
    ),
  };

  interface OlderCallOptions {
    id: string;
    title: string;
    hoursAgo: number;
  }

  const olderCall = ({ id, title, hoursAgo }: OlderCallOptions) => ({
    ...fixtures.ended_summary,
    id,
    title,
    startedAt: storyNow - (hoursAgo + 1) * 3_600_000,
    endedAt: storyNow - hoursAgo * 3_600_000,
  });

  const fourEnded = [
    fixtures.ended_summary,
    olderCall({ id: "call-older-1", title: "Importer retries", hoursAgo: 26 }),
    olderCall({ id: "call-older-2", title: "Pricing page review", hoursAgo: 50 }),
    fixtures.ended_failed,
  ];

  const twelveEnded = Array.from({ length: 12 }, (_, index) => ({
    ...olderCall({
      id: `call-history-${index}`,
      title: `Weekly sync ${12 - index}`,
      hoursAgo: index * 168,
    }),
    createdAt: storyNow - (index + 1) * 168 * 3_600_000,
  }));

  const showsLatestThenAll = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(
      await canvas.findByText(m.calls_recap_block_heading_count({ count: 12 })),
    );
    await expect(await canvas.findAllByRole("article")).toHaveLength(3);
    await userEvent.click(
      await canvas.findByRole("button", { name: m.calls_recap_block_show_all({ count: 12 }) }),
    );
    await expect(await canvas.findAllByRole("article")).toHaveLength(12);
  };

  const liveByViewer = { ...fixtures.live, createdById: STORY_VIEWER_MEMBER_ID };

  const joinableByViewer = { ...fixtures.scheduled_joinable, createdById: STORY_VIEWER_MEMBER_ID };

  interface ReadOnlyMenuOptions {
    readonly canvasElement: HTMLElement;
    readonly callId: string;
    readonly kept: string;
  }

  const expectReadOnlyMenu = async ({ canvasElement, callId, kept }: ReadOnlyMenuOptions) => {
    const canvas = within(canvasElement);
    const body = within(document.body);

    await expect(await canvas.findAllByRole("article")).not.toHaveLength(0);
    await expect(canvas.queryByRole("button", { name: m.calls_recap_join() })).toBeNull();
    await expect(canvas.queryByRole("button", { name: m.common_actions_copy_link() })).toBeNull();
    await expect(canvas.queryByRole("button", { name: m.common_actions_try_again() })).toBeNull();
    await expect(
      canvas.queryByRole("group", { name: m.calls_recap_rsvp_your_answer() }),
    ).toBeNull();

    const card = canvasElement.querySelector<HTMLElement>(`[data-call-id="${callId}"]`);

    if (card === null) throw new Error(`No card for ${callId}`);

    await userEvent.click(
      within(card).getByRole("button", {
        name: m.calls_recap_card_actions_label({ noun: "meeting" }),
      }),
    );
    await expect(await body.findByText(kept)).toBeTruthy();
    await expect(body.queryByText(m.calls_recap_menu_copy_join_link())).toBeNull();
    await expect(body.queryByText(m.calls_recap_menu_invite_people())).toBeNull();
  };

  const { Story } = defineMeta({
    title: "Dashboard/Calls/Calls block",
    component: CallsBlockPlayground,
  });
</script>

<Story name="Loading renders nothing" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground state="loading" /></AvatarDataStoryProvider>
</Story>

<Story name="Error renders nothing" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground state="error" /></AvatarDataStoryProvider>
</Story>

<Story name="Empty renders nothing" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground /></AvatarDataStoryProvider>
</Story>

<Story name="Live" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.live]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Live room meeting groups the room device's voices" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground calls={[liveRoom]} /></AvatarDataStoryProvider>
</Story>

<Story name="Live with the topic" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[{ ...fixtures.live, liveHeadline: TOPIC, liveHeadlineAt: storyNow - 60_000 }]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live with a stale topic" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[{ ...fixtures.live, liveHeadline: TOPIC, liveHeadlineAt: storyNow - 6 * 60_000 }]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live with a long title and topic" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[
        {
          ...fixtures.live,
          title: "Rollout go/no-go for the onboarding checklist",
          liveHeadline: "on whether the importer retries ship before the design partner calls",
          liveHeadlineAt: storyNow - 30_000,
        },
      ]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Live, nobody left" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.live_empty]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Scheduled with answers" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.scheduled]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Scheduled, answered maybe" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[answered("maybe")]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, answered can't" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[answered("declined")]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, not answered yet" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[answered(null)]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, menu with Move the call" asChild play={openCardMenu}>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.scheduled]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Scheduled, moved so everyone is asked again" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[movedAskedAgain]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, several can't" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[manyDeclined]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, no title" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[{ ...fixtures.scheduled, title: null }]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, long title" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[
        {
          ...fixtures.scheduled,
          title: "Rollout go/no-go for the onboarding checklist and the importer retry plan",
        },
      ]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Scheduled, joinable" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.scheduled_joinable]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Ended, working" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.ended_working]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Ended, writing the summary" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[{ ...fixtures.ended_working, processingStatus: "summarizing" }]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, transcribing and writing the summary" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[
        { ...fixtures.ended_working, title: "Digest copy pass" },
        {
          ...fixtures.ended_working,
          id: "call-summarizing",
          title: "Search ranking pass",
          processingStatus: "summarizing",
        },
      ]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Summary preview" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[{ ...fixtures.ended_summary, title: "Rollout go/no-go" }]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, one face" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground calls={[endedWith(1)]} /></AvatarDataStoryProvider>
</Story>

<Story name="Ended, three faces" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground calls={[endedWith(3)]} /></AvatarDataStoryProvider>
</Story>

<Story name="Ended, four faces show +1" asChild>
  <AvatarDataStoryProvider><CallsBlockPlayground calls={[endedWith(4)]} /></AvatarDataStoryProvider>
</Story>

<Story name="Ended, fifteen faces show +12" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[endedWith(15)]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended faces at phone width" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      width={358}
      calls={[
        { ...endedWith(1), degradedGapMinutes: 1 },
        { ...endedWith(3), degradedGapMinutes: 12 },
        endedWith(15),
      ]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Faces on the hovered card surface" asChild>
  <AvatarDataStoryProvider>
    <div class="[&_[data-call-id]]:bg-muted/40">
      <CallsBlockPlayground calls={[endedWith(4), endedWith(15), fixtures.scheduled]} />
    </div>
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended without transcript" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.ended_no_transcript]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Ended, summary failed" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.ended_failed]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Ended, recap deleted by the organiser" asChild>
  <AvatarDataStoryProvider
    ><CallsBlockPlayground calls={[fixtures.ended_recap_deleted]} /></AvatarDataStoryProvider
  >
</Story>

<Story name="Ended, recap deleted by you" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[recapDeletedBy(STORY_VIEWER_MEMBER_ID)]} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, recap deleted by someone not on the call" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[recapDeletedBy("member-admin")]} person={CIRCLE_ADMIN} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Ended, recap deleted at phone width" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      width={358}
      calls={[fixtures.ended_recap_deleted, fixtures.ended_summary]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Mixed list of three" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground calls={[fixtures.live, fixtures.scheduled, fixtures.ended_summary]} />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Read-only connected copy"
  asChild
  play={({ canvasElement }) =>
    expectReadOnlyMenu({
      canvasElement,
      callId: liveByViewer.id,
      kept: m.calls_recap_menu_end_for_everyone(),
    })}
>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <CallsBlockPlayground
        postId="post-read-only"
        calls={[liveByViewer, fixtures.scheduled, fixtures.ended_summary]}
      />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Read-only connected copy, joinable and failed"
  asChild
  play={({ canvasElement }) =>
    expectReadOnlyMenu({
      canvasElement,
      callId: joinableByViewer.id,
      kept: m.calls_recap_menu_cancel_call({ noun: "meeting" }),
    })}
>
  <AvatarDataStoryProvider>
    <CircleWritableStoryFrame writable={false}>
      <CallsBlockPlayground
        postId="post-read-only-failed"
        calls={[joinableByViewer, fixtures.ended_failed]}
      />
    </CircleWritableStoryFrame>
  </AvatarDataStoryProvider>
</Story>

<Story name="Four calls start collapsed" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground postId="post-four-collapsed" calls={fourEnded} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Twelve calls, latest three then all" asChild play={showsLatestThenAll}>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground postId="post-twelve-calls" calls={twelveEnded} />
  </AvatarDataStoryProvider>
</Story>

<Story name="Four calls with one live, collapsed" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      postId="post-four-live"
      calls={[fixtures.live, fixtures.scheduled, fixtures.ended_summary, fixtures.ended_failed]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Four calls, revealed call" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      postId="post-four-revealed"
      calls={fourEnded}
      revealCallId="call-older-2"
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Narrow container" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      width={360}
      calls={[fixtures.live, fixtures.scheduled, fixtures.ended_summary]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story name="Summary preview, no title" asChild>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground
      calls={[{ ...fixtures.ended_summary, degraded: false, degradedGapMinutes: null }]}
    />
  </AvatarDataStoryProvider>
</Story>

<Story
  name="Scheduled with answers, phone"
  asChild
  globals={{ viewport: { value: "mobile1", isRotated: false } }}
>
  <AvatarDataStoryProvider>
    <CallsBlockPlayground width={360} calls={[fixtures.scheduled]} />
  </AvatarDataStoryProvider>
</Story>
