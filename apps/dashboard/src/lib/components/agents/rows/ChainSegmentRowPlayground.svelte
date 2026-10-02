<script lang="ts">
  import ChainSegmentRow from "./ChainSegmentRow.svelte";
  import SegmentRowStoryHost from "./SegmentRowStoryHost.svelte";
  import {
    chainItemRows,
    longChainParts,
    STORY_CHAIN_ANCHOR,
    STORY_CHAIN_PARTS,
    STORY_LIVE_PARTS,
    storyChainSummary,
    storyCore,
    storyLiveItems,
    storyRunningTiming,
    storySegmentRow,
    storyTurn,
  } from "./segmentRowStoryFixtures";

  type ChainScene =
    | "live"
    | "continuing"
    | "collapsed"
    | "expanded"
    | "loading"
    | "error"
    | "empty"
    | "long";

  type SceneViews = Readonly<Record<string, { current: unknown; details: unknown }>>;

  interface Props {
    scene?: ChainScene;
  }

  const { scene = "collapsed" }: Props = $props();

  const LONG_CHAIN_LENGTH = 50;
  const SETTLED_DURATION_MS = 42_000;
  const EMPTY_DURATION_MS = 3200;
  const COMPLETE = { type: "complete" };
  const UNKNOWN = { type: "unknown" };
  const ERRORED = {
    type: "error",
    error: { message: "The sync connection dropped", name: "QueryError" },
  };

  const settledRow = (itemCount: number, durationMs = SETTLED_DURATION_MS) =>
    storySegmentRow({
      kind: "chain",
      summary: storyChainSummary({ itemCount, complete: true, durationMs }),
    });

  const loadedItems = (parts = STORY_CHAIN_PARTS) => ({
    "ai.chainItems": { current: chainItemRows(parts), details: COMPLETE },
  });

  const liveScene = () => {
    const timing = storyRunningTiming();
    const liveItems = storyLiveItems(STORY_LIVE_PARTS);

    return {
      turn: storyTurn({
        turnActive: true,
        chainsActive: true,
        settled: false,
        streaming: true,
        timing,
        startedAt: timing.startedAt,
        liveItems: (anchor) => (anchor === STORY_CHAIN_ANCHOR ? liveItems : []),
      }),
      row: storySegmentRow({
        kind: "chain",
        live: true,
        complete: false,
        summary: storyChainSummary({
          itemCount: liveItems.length,
          complete: false,
          startedAt: timing.startedAt,
        }),
      }),
      views: {},
      openChainAnchor: undefined,
    };
  };

  const continuingScene = () => {
    const timing = storyRunningTiming();
    const persisted = STORY_CHAIN_PARTS.slice(0, 4);
    const liveItems = storyLiveItems(STORY_LIVE_PARTS, STORY_CHAIN_ANCHOR + persisted.length);

    return {
      turn: storyTurn({
        turnActive: true,
        chainsActive: true,
        settled: false,
        streaming: true,
        timing,
        startedAt: timing.startedAt,
        liveItems: (anchor) => (anchor === STORY_CHAIN_ANCHOR ? liveItems : []),
        openChainPatch: (anchor) =>
          anchor === STORY_CHAIN_ANCHOR
            ? {
                complete: false,
                lastStepIndex: 1,
                added: {
                  itemCount: liveItems.length,
                  toolCalls: [],
                  connectedSlugs: [],
                  questionCount: 0,
                },
              }
            : undefined,
      }),
      row: storySegmentRow({
        kind: "chain",
        complete: false,
        summary: storyChainSummary({
          itemCount: persisted.length,
          complete: false,
          startedAt: timing.startedAt,
        }),
      }),
      views: loadedItems(persisted),
      openChainAnchor: undefined,
    };
  };

  const settledScene = (views: SceneViews, open: boolean) => ({
    turn: storyTurn(),
    row: settledRow(STORY_CHAIN_PARTS.length),
    views,
    openChainAnchor: open ? STORY_CHAIN_ANCHOR : undefined,
  });

  const longScene = () => {
    const parts = longChainParts(LONG_CHAIN_LENGTH);

    return {
      turn: storyTurn(),
      row: settledRow(parts.length),
      views: loadedItems(parts),
      openChainAnchor: STORY_CHAIN_ANCHOR,
    };
  };

  const SCENES = {
    live: liveScene,
    continuing: continuingScene,
    collapsed: () => settledScene(loadedItems(), false),
    expanded: () => settledScene(loadedItems(), true),
    loading: () => settledScene({ "ai.chainItems": { current: [], details: UNKNOWN } }, true),
    error: () => settledScene({ "ai.chainItems": { current: [], details: ERRORED } }, true),
    empty: () => ({
      turn: storyTurn(),
      row: settledRow(0, EMPTY_DURATION_MS),
      views: {},
      openChainAnchor: undefined,
    }),
    long: longScene,
  } satisfies Record<ChainScene, () => unknown>;

  const current = $derived(SCENES[scene]());
</script>

{#key scene}
  <SegmentRowStoryHost views={current.views} openChainAnchor={current.openChainAnchor}>
    <ChainSegmentRow core={storyCore} turn={current.turn} row={current.row} />
  </SegmentRowStoryHost>
{/key}
