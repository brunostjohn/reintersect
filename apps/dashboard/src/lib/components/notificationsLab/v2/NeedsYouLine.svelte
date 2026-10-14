<script lang="ts">
  import type { LabPerson, LabStack } from "$lib/components/notificationsLab/types";
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { m } from "@reintersect/copy/messages";
  import { Array } from "effect";
  import { FaceStack } from "$lib/components/circleChat/primitives";
  import LabFace from "$lib/components/notificationsLab/LabFace.svelte";
  import { settle } from "$lib/components/notificationsLab/labMotion";

  interface Props {
    stacks: ReadonlyArray<LabStack>;
    onopen?: () => void;
  }

  const { stacks, onopen }: Props = $props();

  const FACES = 3;

  const people = $derived(
    Array.dedupeWith(
      Array.filterMap(stacks, ({ reason, people: involved }) =>
        Array.head("person" in reason ? [reason.person] : involved),
      ),
      (first: LabPerson, second: LabPerson) => first.id === second.id,
    ),
  );
  const faces = $derived(people.slice(0, FACES));
</script>

{#if stacks.length > 0}
  <button
    type="button"
    class="group flex h-9 w-fit max-w-full items-center gap-2.5 rounded-lg px-2 text-start text-[13px] transition-colors duration-150 hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    onclick={onopen}
  >
    {#key stacks.length}
      <span class="font-medium tabular-nums text-foreground" in:settle>
        {m.notifications_lab_summary_needs_you({ count: stacks.length })}
      </span>
    {/key}
    <span class="sr-only">{m.notifications_lab_action_open_activity()}</span>
    <FaceStack {faces} key={(person) => person.id} overflow={people.length - faces.length}>
      {#snippet face(person)}
        <LabFace {person} class="size-full" />
      {/snippet}
    </FaceStack>
    <ArrowRight
      class="size-3.5 text-muted-foreground transition-transform duration-150 group-hover:translate-x-0.5 motion-reduce:transition-none"
      aria-hidden="true"
    />
  </button>
{:else}
  <p class="flex h-9 items-center px-2 text-[13px] text-muted-foreground">
    {m.notifications_lab_empty_title()}
  </p>
{/if}
