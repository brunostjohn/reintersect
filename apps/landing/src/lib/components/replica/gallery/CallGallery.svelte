<script module lang="ts">
  import type {
    CallCardDisplay,
    CallRoomProps,
    ChatViewProps,
    ShellDisplay,
  } from "$lib/components/replica/types";
  import type { PersonId } from "$lib/story/types";
  import { composerPlaceholder } from "$lib/components/replica/base/chrome";
  import { formatCallClock } from "$lib/components/replica/calls/stage";
  import { callEntry, dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
  import { CALL, DAY_LABELS, PRODUCT_MESSAGES } from "$lib/story/fixtures";

  interface RoomState {
    id: string;
    label: string;
    room: Omit<CallRoomProps, "compact">;
  }

  interface CardState {
    id: string;
    label: string;
    display: CallCardDisplay;
  }

  interface StageOptions {
    speaker: PersonId;
    lineId: string;
    echo: boolean;
    request?: number;
    items: number;
    minute: number;
  }

  const MINUTE_MS = 60_000;

  const SHELL: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1 };

  const tiles = (speaker: PersonId) =>
    CALL.people.map((person) => ({
      person,
      speaking: person === speaker ? 1 : 0,
      muted: person === "sam" && speaker !== "sam",
    }));

  const line = (id: string) => CALL.lines.find((candidate) => candidate.id === id) ?? CALL.lines[0];

  const doIt = (started: number) => ({ started, spinMs: 300, startedBy: CALL.request.startedBy });

  const room = ({ speaker, lineId, echo, request, items, minute }: StageOptions) => ({
    stage: {
      call: CALL,
      tiles: tiles(speaker),
      echo: echo ? { progress: 1, leave: request === undefined ? 0 : 1 } : null,
      request:
        request === undefined
          ? null
          : { progress: 1, leave: request, yielded: 0, ...doIt(request) },
      followUps: [],
      caption: { line: line(lineId), progress: 1 },
      elapsed: formatCallClock(minute * MINUTE_MS),
    },
    panel: {
      progress: 1,
      items: CALL.items.slice(0, items).map((item, index) => ({
        item,
        progress: 1,
        at: formatCallClock((minute - items + index) * MINUTE_MS + 14_000),
        doIt: item.id === CALL.request.itemId ? doIt(request ?? 0) : undefined,
      })),
    },
    elapsedMs: 0,
  });

  const ROOM_STATES: readonly RoomState[] = [
    {
      id: "join",
      label: "Join: Priya speaking, the echo hidden, nothing caught yet",
      room: room({ speaker: "priya", lineId: "l-tour", echo: false, items: 0, minute: 3 }),
    },
    {
      id: "ask",
      label: "Priya's ask as a request echo with Do it, two items caught",
      room: room({
        speaker: "priya",
        lineId: "l-invited",
        echo: true,
        request: 0,
        items: 2,
        minute: 9,
      }),
    },
    {
      id: "doit",
      label: "Maya pressed Do it: the echo hands off to the Context tab, where her agent is on it",
      room: room({
        speaker: "maya",
        lineId: "l-owner",
        echo: true,
        request: 1,
        items: 3,
        minute: 10,
      }),
    },
    {
      id: "more",
      label: "Six items, Priya taking the tour out of the email",
      room: room({
        speaker: "priya",
        lineId: "l-email",
        echo: true,
        request: 1,
        items: 6,
        minute: 14,
      }),
    },
  ];

  const card = (ended: number, filed: number) => ({
    call: CALL,
    progress: 1,
    ended,
    topics: filed > 0 ? CALL.topics.map((topic) => ({ topic, progress: 1, phaseProgress: 1 })) : [],
  });

  const CARD_STATES: readonly CardState[] = [
    { id: "live", label: "Live", display: card(0, 0) },
    { id: "ended", label: "Ended with the recap", display: card(1, 0) },
    { id: "filed", label: "Topics filed and Agreed", display: card(1, 1) },
  ];

  const CHAT: Omit<ChatViewProps, "compact"> = {
    entries: [
      dayEntry({ id: "day-today", label: DAY_LABELS.today }),
      messageEntry({
        message: PRODUCT_MESSAGES.watched,
        display: { tag: { progress: 1, phase: "agreed" } },
      }),
      messageEntry({ message: PRODUCT_MESSAGES.sevenSteps, display: { grouped: true } }),
      callEntry(CALL.id, card(1, 1)),
    ],
    composer: { placeholder: composerPlaceholder("Product"), text: "", sendPress: 0 },
    elapsedMs: 0,
  };
</script>

<script lang="ts">
  import CallCard from "$lib/components/replica/calls/CallCard.svelte";
  import CallRoom from "$lib/components/replica/calls/CallRoom.svelte";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";

  const compactStates = ROOM_STATES.slice(0, 2);
</script>

<section class="call-gallery" data-gallery="calls">
  <h2 class="call-gallery-heading">Call room at 1280 by 820</h2>

  {#each ROOM_STATES as state (state.id)}
    <figure class="call-gallery-item" id="call-{state.id}">
      <figcaption>{state.label}</figcaption>
      <div class="call-gallery-desktop">
        <ReplicaRoot compact={false}>
          <AppShell shell={SHELL} compact={false}>
            <CallRoom {...state.room} compact={false} />
          </AppShell>
        </ReplicaRoot>
      </div>
    </figure>
  {/each}

  <h2 class="call-gallery-heading">Call room compact at 390 wide</h2>

  <div class="call-gallery-row">
    {#each compactStates as state (state.id)}
      <figure class="call-gallery-item" id="call-compact-{state.id}">
        <figcaption>{state.label}</figcaption>
        <div class="call-gallery-phone">
          <ReplicaRoot compact>
            <CallRoom {...state.room} panel={null} compact />
          </ReplicaRoot>
        </div>
      </figure>
    {/each}
  </div>

  <h2 class="call-gallery-heading">Call card in Product chat</h2>

  <div class="call-gallery-row">
    {#each CARD_STATES as state (state.id)}
      <figure class="call-gallery-item" id="call-card-{state.id}">
        <figcaption>{state.label}</figcaption>
        <div class="call-gallery-card">
          <ReplicaRoot compact={false}>
            <CallCard display={state.display} />
          </ReplicaRoot>
        </div>
      </figure>
    {/each}
  </div>

  <figure class="call-gallery-item" id="call-card-stream">
    <figcaption>The card in the stream, topics filed</figcaption>
    <div class="call-gallery-desktop">
      <ReplicaRoot compact={false}>
        <AppShell shell={SHELL} compact={false}>
          <ChatView {...CHAT} compact={false} />
        </AppShell>
      </ReplicaRoot>
    </div>
  </figure>
</section>

<style>
  .call-gallery {
    display: flex;
    flex-direction: column;
    gap: 40px;
    padding: 40px 24px 80px;
  }

  .call-gallery-heading {
    color: #fafafa;
    font-size: 20px;
    font-weight: 600;
  }

  .call-gallery-item {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0;
  }

  .call-gallery-item figcaption {
    color: #a1a1aa;
    font-size: 14px;
  }

  .call-gallery-desktop {
    max-width: 100%;
    overflow-x: auto;
  }

  .call-gallery-desktop > :global(*) {
    width: max-content;
    border: 1px solid #303036;
    border-radius: 12px;
    overflow: hidden;
  }

  .call-gallery-row {
    display: flex;
    flex-wrap: wrap;
    gap: 32px;
  }

  .call-gallery-phone {
    display: flex;
    width: 390px;
    height: 780px;
    overflow: hidden;
    border: 1px solid #303036;
    border-radius: 24px;
  }

  .call-gallery-phone > :global(*) {
    flex: 1;
    display: flex;
  }

  .call-gallery-card {
    width: 768px;
    max-width: 100%;
    border: 1px solid #303036;
    border-radius: 12px;
    overflow: hidden;
  }

  .call-gallery-card > :global(*) {
    padding: 8px 0 16px;
  }
</style>
