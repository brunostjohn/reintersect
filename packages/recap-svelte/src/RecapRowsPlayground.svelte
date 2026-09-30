<script lang="ts">
  import type { RecapChatMessage, RecapOffRecordGap, RecapPerson } from "./types";
  import { m } from "@reintersect/copy/messages";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import RecapChatRow from "./RecapChatRow.svelte";
  import RecapListRetry from "./RecapListRetry.svelte";
  import RecapOffRecordRow from "./RecapOffRecordRow.svelte";
  import RecapRowSkeleton from "./RecapRowSkeleton.svelte";
  import RecapTranscriptRow from "./RecapTranscriptRow.svelte";
  import { RECAP_PEOPLE, recapTranscriptFixture } from "./recapFixtures";
  import { recapGapsAround } from "./recapGaps";
  import { provideGuestRecapContent } from "./recapGuestContent.svelte";
  import { PLAIN_RECAP_IMAGES } from "./recapImages";

  interface Props {
    highlightSeq?: number;
    highlightMessage?: string;
    gaps?: readonly RecapOffRecordGap[];
  }

  const { highlightSeq = 4, highlightMessage, gaps = [] }: Props = $props();

  const SENT_AT = Date.UTC(2026, 8, 22, 15, 20);

  const PEOPLE = new Map<string, RecapPerson>(RECAP_PEOPLE.map((person) => [person.id, person]));

  const CHAT: readonly RecapChatMessage[] = [
    {
      id: "chat-1",
      participantId: "sam",
      name: "Sam Okafor",
      body: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Dropping the pricing doc link here." }],
          },
        ],
      },
      text: "Dropping the pricing doc link here.",
      createdAt: SENT_AT,
      reactions: [
        { emoji: "📌", count: 2, identities: [] },
        { emoji: "👍", count: 1, identities: [] },
      ],
    },
    {
      id: "chat-2",
      participantId: "priya",
      name: "Priya Shah",
      body: {
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "Thanks. Can we look at the annual toggle next?" }],
          },
        ],
      },
      text: "Thanks. Can we look at the annual toggle next?",
      createdAt: SENT_AT + 60_000,
      reactions: [{ emoji: "👀", count: 3, identities: [] }],
    },
  ];

  const { segments } = recapTranscriptFixture;

  setIsPhoneContext();
  provideGuestRecapContent(() => ({ legend: [], images: PLAIN_RECAP_IMAGES }));
</script>

<div class="flex w-[min(420px,calc(100vw-2rem))] flex-col gap-6 bg-background p-4 text-foreground">
  <div data-recap-scroller="transcript" class="-mx-2">
    {#each segments as segment, index (segment.id)}
      {@const around = recapGapsAround({
        gaps,
        segment,
        previous: segments[index - 1],
        next: segments[index + 1],
      })}
      {#each around.before as gap (gap.startMs)}
        <RecapOffRecordRow {gap} />
      {/each}
      <RecapTranscriptRow
        {segment}
        previous={segments[index - 1]}
        person={PEOPLE.get(segment.participantId)}
        highlighted={segment.seq === highlightSeq}
      />
      {#each around.after as gap (gap.startMs)}
        <RecapOffRecordRow {gap} />
      {/each}
    {/each}
  </div>

  <div data-recap-scroller="chat" class="-mx-2">
    {#each CHAT as message (message.id)}
      <RecapChatRow
        {message}
        person={PEOPLE.get(message.participantId)}
        viewer="guest"
        highlighted={message.id === highlightMessage}
      />
    {/each}
  </div>

  <div class="-mx-2">
    <RecapRowSkeleton />
    <RecapListRetry message={m.calls_recap_transcript_load_failed()} onRetry={() => undefined} />
  </div>
</div>
