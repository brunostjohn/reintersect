<script lang="ts">
  import type {
    BriefSentence,
    RiverDigest,
  } from "$lib/components/notificationsLab/labScenarioFixtures";
  import type { AppAmbient } from "$lib/components/notificationsLab/sourceFixtures";
  import type { LabAmbient, LabStack, LabStatus } from "$lib/components/notificationsLab/types";
  import { m } from "@reintersect/copy/messages";
  import { Skeleton } from "@reintersect/ui";
  import AgentRunsLine from "$lib/components/notificationsLab/AgentRunsLine.svelte";
  import AmbientLine from "$lib/components/notificationsLab/AmbientLine.svelte";
  import AppAmbientLine from "$lib/components/notificationsLab/AppAmbientLine.svelte";
  import LabEmpty from "$lib/components/notificationsLab/LabEmpty.svelte";
  import LabError from "$lib/components/notificationsLab/LabError.svelte";
  import LabSection from "$lib/components/notificationsLab/LabSection.svelte";
  import { settle } from "$lib/components/notificationsLab/labMotion";
  import RiverDigestLine from "$lib/components/notificationsLab/RiverDigestLine.svelte";
  import StackList from "$lib/components/notificationsLab/StackList.svelte";
  import StackSkeleton from "$lib/components/notificationsLab/StackSkeleton.svelte";
  import AwayBrief from "./AwayBrief.svelte";
  import NeedsYouLine from "./NeedsYouLine.svelte";
  import SinceLastLooked from "./SinceLastLooked.svelte";

  interface RunTally {
    readonly runs: number;
    readonly changes: number;
  }

  interface Props {
    status: LabStatus;
    away?: boolean;
    brief: ReadonlyArray<BriefSentence>;
    awaySince: string;
    nouns: string;
    since: ReadonlyArray<BriefSentence>;
    lastLooked: string;
    needsYou: ReadonlyArray<LabStack>;
    now: ReadonlyArray<LabStack>;
    earlier: ReadonlyArray<LabStack>;
    yesterday: ReadonlyArray<RiverDigest>;
    week: ReadonlyArray<RiverDigest>;
    yesterdayRuns?: RunTally;
    weekRuns?: RunTally;
    around: ReadonlyArray<LabAmbient>;
    apps: ReadonlyArray<AppAmbient>;
    onopenactivity?: () => void;
  }

  let {
    status,
    away = $bindable(false),
    brief,
    awaySince,
    nouns,
    since,
    lastLooked,
    needsYou,
    now,
    earlier,
    yesterday,
    week,
    yesterdayRuns,
    weekRuns,
    around,
    apps,
    onopenactivity,
  }: Props = $props();

  const fresh = $derived(
    [
      { id: "now", title: m.notifications_lab_river_now(), stacks: now },
      { id: "earlier", title: m.notifications_lab_river_earlier(), stacks: earlier },
    ].filter((group) => group.stacks.length > 0),
  );
  const aged = $derived(
    [
      {
        id: "yesterday",
        title: m.notifications_lab_river_yesterday(),
        digests: yesterday,
        runs: yesterdayRuns,
      },
      { id: "week", title: m.notifications_lab_river_week(), digests: week, runs: weekRuns },
    ].filter((group) => group.digests.length > 0 || group.runs !== undefined),
  );
</script>

<div class="@container/home mx-auto w-full max-w-5xl px-4 py-6">
  {#if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <div class="grid gap-10 @[60rem]/home:grid-cols-[minmax(0,1fr)_17rem]">
      <div class="flex min-w-0 flex-col gap-8">
        {#if status === "loading"}
          <div class="flex flex-col gap-2 px-1">
            <Skeleton class="h-4 w-40" />
            <Skeleton class="h-4 w-full max-w-lg" />
            <Skeleton class="h-4 w-2/3" />
          </div>
          <StackSkeleton count={3} compact />
        {:else}
          <div class="flex flex-col gap-3">
            {#if away}
              <div out:settle={{ duration: 160 }}>
                <AwayBrief
                  since={awaySince}
                  sentences={brief}
                  {nouns}
                  oncaughtup={() => (away = false)}
                />
              </div>
            {:else}
              <SinceLastLooked lines={since} {lastLooked} />
            {/if}
            <NeedsYouLine stacks={needsYou} onopen={onopenactivity} />
          </div>

          {#each fresh as group (group.id)}
            <LabSection title={group.title}>
              <StackList stacks={group.stacks} />
            </LabSection>
          {/each}

          {#each aged as group (group.id)}
            <LabSection title={group.title}>
              <div class="flex flex-col">
                {#if group.runs}
                  <AgentRunsLine {nouns} runs={group.runs.runs} changes={group.runs.changes} />
                {/if}
                {#each group.digests as digest (digest.id)}
                  <RiverDigestLine {digest} />
                {/each}
              </div>
            </LabSection>
          {/each}
        {/if}
      </div>

      {#if status === "ready" && (around.length > 0 || apps.length > 0)}
        <aside class="@[60rem]/home:sticky @[60rem]/home:top-6 @[60rem]/home:self-start">
          <LabSection title={m.notifications_lab_river_around()}>
            <div class="flex flex-col">
              {#each around as item (item.circle.id)}
                <AmbientLine ambient={item} stacked />
              {/each}
              {#each apps as item (item.app.id)}
                <AppAmbientLine app={item.app} count={item.count} />
              {/each}
            </div>
          </LabSection>
        </aside>
      {/if}
    </div>
  {/if}
</div>
