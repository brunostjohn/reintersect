<script module lang="ts">
  export type HomeStory = "away" | "since" | "nothing";
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { LabStatus } from "./types";
  import { untrack } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { APP_AMBIENT } from "$lib/components/notificationsLab/sourceFixtures";
  import HomeRead from "./HomeRead.svelte";
  import {
    AGENT_NOUNS,
    AROUND_V2,
    AWAY_BRIEF,
    AWAY_SINCE,
    LAST_LOOKED,
    NEEDS_YOU_STACKS,
    RIVER_EARLIER_V2,
    RIVER_NOW_V2,
    RUNS_WEEK,
    RUNS_YESTERDAY,
    SINCE_LINES,
    WEEK_V2,
    YESTERDAY_V2,
  } from "./homeV2Fixtures";

  interface Props {
    story: HomeStory;
    status?: LabStatus;
    theme?: StoryTheme;
  }

  const { story, status = "ready", theme }: Props = $props();

  let away = $state(untrack(() => story === "away"));
</script>

<PrimitiveStoryFrame {theme} width="main" class="mx-auto">
  <HomeRead
    {status}
    bind:away
    brief={AWAY_BRIEF}
    awaySince={AWAY_SINCE}
    nouns={AGENT_NOUNS}
    since={story === "nothing" ? [] : SINCE_LINES}
    lastLooked={LAST_LOOKED}
    needsYou={NEEDS_YOU_STACKS}
    now={story === "nothing" ? [] : RIVER_NOW_V2}
    earlier={RIVER_EARLIER_V2}
    yesterday={YESTERDAY_V2}
    week={WEEK_V2}
    yesterdayRuns={RUNS_YESTERDAY}
    weekRuns={RUNS_WEEK}
    around={AROUND_V2}
    apps={APP_AMBIENT}
  />
</PrimitiveStoryFrame>
