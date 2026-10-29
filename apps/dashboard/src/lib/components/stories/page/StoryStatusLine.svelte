<script lang="ts">
  import type { StoryPhase } from "@reintersect/effect/schema";
  import type { StoryByIdResult, StoryPhaseChangeRow } from "@reintersect/zero";
  import CheckIcon from "@lucide/svelte/icons/check";
  import { m } from "@reintersect/copy/messages";
  import { STORY_PHASES } from "@reintersect/effect/schema";
  import { cn, mergeProps, useTimestamp } from "@reintersect/ui";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { queries } from "@reintersect/zero";
  import { Option } from "effect";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { MachineText, StatusWhy } from "$lib/components/circleChat/primitives";
  import { useStoryDocumentReady } from "$lib/components/stories/document/storyDocumentReadiness.svelte";
  import { storyFirstName } from "$lib/components/stories/document/storyGateLabels.svelte";
  import StoryPhaseChip from "$lib/components/stories/list/StoryPhaseChip.svelte";
  import {
    storyChipView,
    storyOutsidePersonIds,
    storyPhaseLabel,
    storyWaitingPersonId,
  } from "$lib/components/stories/list/storyRows";
  import { useZeroQuery } from "$lib/components/zero";
  import StoryWaitingPeople from "./StoryWaitingPeople.svelte";
  import { useStorySetPhase } from "./storySetPhase.svelte";
  import { storyWaitingPeople, storyWaitingPeopleSettled } from "./storyWaitingPeople";

  type StoryStatusRow = Pick<
    NonNullable<StoryByIdResult>,
    | "id"
    | "phase"
    | "phaseSource"
    | "phaseChangedAt"
    | "waitingOnMemberIds"
    | "waitingOnPersonIds"
    | "waitingOnProbablePersonIds"
    | "waitingOnLabel"
    | "whereStands"
  >;

  interface Props {
    story: StoryStatusRow;
    change?: StoryPhaseChangeRow;
  }

  const { story, change }: Props = $props();

  const auth = useAuthContext();

  let open = $state(false);

  const waitingPersonId = $derived(
    Option.getOrUndefined(storyWaitingPersonId(story, auth.memberId)),
  );
  const setterId = $derived(change?.source === "person" ? change.memberId : null);
  const waitingPerson = useZeroQuery(() =>
    waitingPersonId === undefined
      ? undefined
      : queries.people.person({ memberId: waitingPersonId }),
  );
  const setter = useZeroQuery(() =>
    setterId === null || setterId === auth.memberId
      ? undefined
      : queries.people.person({ memberId: setterId }),
  );
  const outsideIds = $derived(storyOutsidePersonIds(story));
  const outside = useZeroQuery(() =>
    outsideIds.length === 0
      ? undefined
      : queries.stories.waitingPeople({ personIds: [...outsideIds] }),
  );
  const storyPhase = useStorySetPhase();
  const changedAt = useTimestamp(() => ({
    time: new Date(story.phaseChangedAt),
    live: false,
    format: "compact",
  }));

  const firstName = $derived(
    Option.map(Option.fromNullable(waitingPerson.current), (person) => storyFirstName(person.user)),
  );
  const chip = $derived(
    storyChipView({ row: story, viewerId: auth.memberId, firstName, outside: [] }),
  );
  const label = $derived(storyPhaseLabel({ ...chip, viewerId: auth.memberId }));
  const setterLabel = $derived.by(() => {
    if (story.phaseSource !== "person") return m.circle_chat_status_set_by_reintersect();
    if (setterId === auth.memberId) return m.circle_chat_status_set_by_you();

    return Option.match(Option.fromNullable(setter.current), {
      onNone: () => m.circle_chat_status_set_by_person(),
      onSome: (person) => m.circle_chat_status_set_by({ name: storyFirstName(person.user) }),
    });
  });
  const why = $derived(change?.why?.trim() ?? "");
  const whereStands = $derived(story.whereStands?.trim() ?? "");

  const outsideRows = $derived(outside.current ?? []);
  const waitingPeople = $derived(storyWaitingPeople({ story, rows: outsideRows }));

  useStoryDocumentReady({
    key: "story-waiting-people",
    ready: () =>
      storyWaitingPeopleSettled({
        story,
        rows: outsideRows,
        complete: outside.complete,
        failed: outside.error !== undefined,
      }),
  });

  const choose = (phase: StoryPhase) => {
    open = false;
    storyPhase.set(story, phase);
  };
</script>

{#snippet card()}
  <div class="flex min-w-0 flex-col gap-2">
    <div class="flex min-w-0 items-start justify-between gap-3">
      <p
        class="m-0 flex min-w-0 items-start gap-1.5 text-[13px] font-medium leading-5 text-foreground"
      >
        <PhaseGlyph phase={story.phase} class="mt-[3px]" />
        <span class="min-w-0 text-pretty break-words">{label}</span>
      </p>
      <p
        class="m-0 mt-0.5 flex shrink-0 items-center gap-1 text-[11px] font-medium leading-4 text-muted-foreground"
      >
        <span class="max-w-32 truncate">{setterLabel}</span>
        <span aria-hidden="true">·</span>
        <span class="tabular-nums">{changedAt.time}</span>
      </p>
    </div>

    {#if why}
      <MachineText wrap class="text-[13px] leading-[1.45]">{why}</MachineText>
    {/if}

    <fieldset
      class="m-0 -mx-1 flex min-w-0 flex-col border-0 border-t border-card-foreground/10 p-0 pt-1.5"
    >
      <legend class="contents">
        <span class="block px-1 pb-1 text-[11px] font-medium leading-4 text-muted-foreground">
          {m.stories_page_status_change()}
        </span>
      </legend>
      {#each STORY_PHASES as phase (phase)}
        <button
          type="button"
          aria-pressed={phase === story.phase}
          class="flex h-8 items-center gap-2 rounded-md px-1.5 text-[13px] text-foreground/90 transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:h-11"
          onclick={() => choose(phase)}
          data-story-phase-option={phase}
        >
          <PhaseGlyph {phase} />
          <span class="min-w-0 flex-1 truncate text-start">
            {m.circle_chat_status_phase({ phase })}
          </span>
          <CheckIcon class={cn("size-4 shrink-0", phase !== story.phase && "text-transparent")} />
        </button>
      {/each}
    </fieldset>
  </div>
{/snippet}

<div class="flex min-w-0 flex-col items-start gap-1" data-story-status-line="">
  <StatusWhy bind:open label={m.circle_chat_status_why_label()} cited={null} summary={card}>
    {#snippet trigger(triggerProps)}
      <button
        {...mergeProps(triggerProps, { onclick: () => (open = true) })}
        type="button"
        class="-mx-1 inline-flex min-h-7 min-w-0 max-w-[calc(100%+0.5rem)] items-center rounded-md px-1 transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted/60 [@media(pointer:coarse)]:min-h-9"
        data-story-status-chip=""
      >
        <StoryPhaseChip {chip} class="max-w-full font-medium text-foreground" />
      </button>
    {/snippet}
  </StatusWhy>

  {#if whereStands}
    <MachineText wrap class="text-[13px] leading-5">{whereStands}</MachineText>
  {/if}

  <StoryWaitingPeople people={waitingPeople} />
</div>
