<script lang="ts">
  import type { SlackImportRow } from "$lib/components/slackImport/types";
  import type { CircleDraftChannel, CircleDraftGroupSource } from "./types";
  import { cn, Toaster, Tooltip } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { useSlackImportActions } from "$lib/components/slackImport/slackImportActions.svelte";
  import { useSlackImport } from "$lib/components/slackImport/useSlackImport.svelte";
  import CirclesPanel from "./CirclesPanel.svelte";
  import { circlesStepView, showsWorkbench } from "./circlesStepView";
  import { provideCirclesStoryContext } from "./circlesStoryContext";
  import {
    STORY_CHANNELS,
    STORY_GROUPS,
    STORY_IMPORT_ID,
    STORY_WINDOW_DAYS,
  } from "./circlesStoryFixtures";

  type CirclesStoryState = "working" | "failed" | "reconnect" | "empty" | "populated" | "reviewing";

  interface Props {
    state?: CirclesStoryState;
    channels?: readonly CircleDraftChannel[];
    groups?: readonly CircleDraftGroupSource[];
    circlesStatus?: SlackImportRow["circlesStatus"];
  }

  const {
    state = "populated",
    channels = STORY_CHANNELS,
    groups = STORY_GROUPS,
    circlesStatus,
  }: Props = $props();

  const PROPOSAL_STATUS = {
    working: "running",
    failed: "failed",
    reconnect: "failed",
    empty: "completed",
    populated: "completed",
    reviewing: "completed",
  } as const;

  const FAILED_STAGE = {
    working: null,
    failed: "proposal",
    reconnect: "circles",
    empty: null,
    populated: null,
    reviewing: null,
  } as const;

  const storyState = untrack(() => state);
  const storyChannels = untrack(() => channels);
  const storyGroups = untrack(() => groups);
  const settled = storyState === "populated" || storyState === "reviewing";
  const reviewing = storyState === "reviewing";
  const storyCirclesStatus = untrack(() => circlesStatus) ?? (reviewing ? "completed" : "idle");
  const circlesFailed = storyCirclesStatus === "failed";
  const creationFailureCode = circlesFailed ? "internal" : null;

  const importRow = {
    id: STORY_IMPORT_ID,
    source: "oauth",
    status: circlesFailed || storyState === "reconnect" ? "failed" : "active",
    wizardStep: reviewing ? "people" : "circles",
    organizationId: "organization-story",
    slackTeamName: "Acme",
    slackTeamIconUrl: null,
    circlesConfirmedAt: reviewing ? Date.UTC(2026, 8, 24) : null,
    proposalStatus: PROPOSAL_STATUS[storyState],
    circlesStatus: storyCirclesStatus,
    probeStatus: "completed",
    windowDays: STORY_WINDOW_DAYS,
    channelCount: storyState === "empty" ? 0 : storyChannels.length,
    personCount: 17,
    failedStage: circlesFailed ? "circles" : FAILED_STAGE[storyState],
    failureCode: storyState === "reconnect" ? "slackScopeMissing" : creationFailureCode,
    groups: settled ? storyGroups : [],
    channels: storyState === "empty" ? [] : storyChannels,
    exportParts: [],
  } as const;

  provideCirclesStoryContext(importRow);

  const importState = useSlackImport();
  const actions = useSlackImportActions();

  const wide = showsWorkbench(
    circlesStepView({ row: importRow, reviewing, channels: importRow.channels.length }),
  );
</script>

<Tooltip.Provider>
  <div
    class={cn("w-full bg-background p-4 text-foreground", wide ? "max-w-screen-xl" : "max-w-2xl")}
  >
    <CirclesPanel
      {importState}
      {actions}
      {reviewing}
      onBack={() => undefined}
      onContinue={() => undefined}
    />
  </div>
</Tooltip.Provider>

<Toaster />
