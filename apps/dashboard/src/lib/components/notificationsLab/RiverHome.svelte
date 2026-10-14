<script lang="ts">
  import type { RiverDigest } from "./labScenarioFixtures";
  import type { LabAmbient, LabStack, LabStatus } from "./types";
  import Pin from "@lucide/svelte/icons/pin";
  import { m } from "@reintersect/copy/messages";
  import AmbientLine from "./AmbientLine.svelte";
  import LabEmpty from "./LabEmpty.svelte";
  import LabError from "./LabError.svelte";
  import LabSection from "./LabSection.svelte";
  import RiverDigestLine from "./RiverDigestLine.svelte";
  import StackCard from "./StackCard.svelte";
  import StackList from "./StackList.svelte";
  import StackSkeleton from "./StackSkeleton.svelte";

  interface Props {
    status: LabStatus;
    pinned: ReadonlyArray<LabStack>;
    now: ReadonlyArray<LabStack>;
    earlier: ReadonlyArray<LabStack>;
    yesterday: ReadonlyArray<RiverDigest>;
    week: ReadonlyArray<RiverDigest>;
    ambient: ReadonlyArray<LabAmbient>;
  }

  const { status, pinned, now, earlier, yesterday, week, ambient }: Props = $props();

  const fresh = $derived([
    { id: "now", title: m.notifications_lab_river_now(), stacks: now },
    { id: "earlier", title: m.notifications_lab_river_earlier(), stacks: earlier },
  ]);
  const aged = $derived([
    { id: "yesterday", title: m.notifications_lab_river_yesterday(), digests: yesterday },
    { id: "week", title: m.notifications_lab_river_week(), digests: week },
  ]);
</script>

<div class="@container/river mx-auto w-full max-w-5xl px-4 py-6">
  {#if status === "error"}
    <LabError />
  {:else if status === "empty"}
    <LabEmpty />
  {:else}
    <div class="grid gap-10 @[60rem]/river:grid-cols-[minmax(0,1fr)_17rem]">
      <div class="flex min-w-0 flex-col gap-8">
        <section
          class="flex flex-col gap-2 rounded-2xl bg-muted/[0.55] p-1.5 dark:bg-muted/40"
          aria-label={m.notifications_lab_section_needs_you()}
        >
          <header class="flex h-7 items-center gap-1.5 px-2 text-[13px]">
            <Pin class="size-3.5 text-muted-foreground" aria-hidden="true" />
            <h2 class="font-medium text-foreground">{m.notifications_lab_section_needs_you()}</h2>
            <span class="text-muted-foreground">{m.notifications_lab_river_pinned_hint()}</span>
          </header>
          {#if status === "loading"}
            <StackSkeleton count={2} class="[&>div]:bg-background" />
          {:else}
            <div class="flex flex-col gap-1.5">
              {#each pinned as stack (stack.id)}
                <StackCard {stack} />
              {/each}
            </div>
          {/if}
        </section>

        {#if status === "ready"}
          {#each fresh as group (group.id)}
            <LabSection title={group.title}>
              <StackList stacks={group.stacks} />
            </LabSection>
          {/each}

          {#each aged as group (group.id)}
            <LabSection title={group.title}>
              <div class="flex flex-col">
                {#each group.digests as digest (digest.id)}
                  <RiverDigestLine {digest} />
                {/each}
              </div>
            </LabSection>
          {/each}
        {/if}
      </div>

      {#if status === "ready" && ambient.length > 0}
        <aside class="@[60rem]/river:sticky @[60rem]/river:top-6 @[60rem]/river:self-start">
          <LabSection title={m.notifications_lab_river_around()}>
            <div class="flex flex-col">
              {#each ambient as item (item.circle.id)}
                <AmbientLine ambient={item} stacked />
              {/each}
            </div>
          </LabSection>
        </aside>
      {/if}
    </div>
  {/if}
</div>
