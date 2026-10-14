<script module lang="ts">
  import { ConversationPhaseSchema } from "@reintersect/effect/schema";
  import { Option, Schema } from "effect";
  import { postIdOf } from "$lib/story/chatPlayground/chatRowFixtures";

  const MoveArgs = Schema.Struct({
    postId: Schema.String,
    phase: ConversationPhaseSchema,
    circleStatusId: Schema.optional(Schema.NullOr(Schema.String)),
  });

  const decodeMove = Schema.decodeUnknownOption(MoveArgs);

  // i18n-ignore: a simulated server rejection that never renders
  const MOVE_REJECTED = "The server rejected the move";

  const DESCRIBED_POST_ID = postIdOf("status-page");

  const LONG_STATUS_POST_ID = postIdOf("hexclave-sso");
</script>

<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type { LineStoryState } from "$lib/components/circleChat/linePendingStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { BoardSource } from "./boardColumns";
  import type { ViewStoryState } from "./viewStoryState";
  import { untrack } from "svelte";
  import ChatStoryProvider, {
    CHAT_STORY_TEAM,
  } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { describingRow } from "$lib/components/circleChat/linePendingStoryFixtures";
  import { STORY_NOW } from "$lib/components/circleChat/primitives/primitiveStoryFixtures";
  import { provideCircleWritable } from "$lib/components/connect/circleWritable.svelte";
  import {
    busyBoardCards,
    launchWeekCards,
    STORY_LONG_STATUS,
    STORY_PROPOSED_STATUS,
    STORY_STATUSES,
    STORY_VIEWER_MEMBER_ID,
  } from "./boardStoryFixtures";
  import CircleBoard from "./CircleBoard.svelte";
  import { STORY_MISSING, storyListView } from "./viewStoryState";

  interface Props {
    theme?: StoryTheme;
    fixture?: ViewStoryState;
    statuses?: boolean;
    longStatus?: boolean;
    moveFails?: boolean;
    readOnly?: boolean;
    busy?: boolean;
    describing?: LineStoryState;
  }

  const {
    theme,
    fixture = "populated",
    statuses = false,
    longStatus = false,
    moveFails = false,
    readOnly = false,
    busy = false,
    describing,
  }: Props = $props();

  provideCircleWritable(() => !readOnly);

  const statusRows = untrack(() => {
    if (!statuses) return [];

    const custom = longStatus
      ? [...Object.values(STORY_STATUSES), STORY_LONG_STATUS]
      : Object.values(STORY_STATUSES);

    return [...custom, STORY_PROPOSED_STATUS];
  });

  const withLongStatus = (row: BoardSource): BoardSource =>
    row.id === LONG_STATUS_POST_ID
      ? { ...row, circleStatusId: STORY_LONG_STATUS.id, circleStatus: STORY_LONG_STATUS }
      : row;

  let rows = $state(
    untrack(() => {
      const launched = busy ? busyBoardCards() : launchWeekCards({ statuses });
      const cards = longStatus ? launched.map(withLongStatus) : launched;

      if (describing === undefined) return cards;

      return cards.map(
        (row): BoardSource =>
          row.id === DESCRIBED_POST_ID ? describingRow(row, { describing, now: STORY_NOW }) : row,
      );
    }),
  );

  const viewFor = (queryName: string | undefined) => {
    if (queryName === "circleChat.board") return storyListView(fixture, rows);
    if (queryName === "circleChat.statuses") return storyListView(fixture, statusRows);

    return STORY_MISSING;
  };

  const mutate = ({ args }: StoryZeroMutation) => {
    const move = decodeMove(args);

    if (moveFails) return Promise.reject(new Error(MOVE_REJECTED));
    if (Option.isNone(move)) return Promise.resolve();

    const { postId, phase, circleStatusId } = move.value;
    const status = statusRows.find(({ id }) => id === circleStatusId);

    rows = rows.map((row) =>
      row.id === postId
        ? {
            ...row,
            phase,
            phaseSource: "person" as const,
            circleStatusId: status?.id ?? null,
            circleStatus: status,
          }
        : row,
    );

    return Promise.resolve();
  };
</script>

<ChatStoryProvider {viewFor} {mutate} memberId={STORY_VIEWER_MEMBER_ID} {theme} width="main">
  <div
    class="h-[720px] overflow-hidden rounded-xl border border-border/70 max-md:h-[calc(100dvh-3rem)] max-md:rounded-none max-md:border-x-0"
    data-board-story=""
  >
    <CircleBoard teamId={CHAT_STORY_TEAM.id} teamSlug={CHAT_STORY_TEAM.slug} now={STORY_NOW} />
  </div>
</ChatStoryProvider>
