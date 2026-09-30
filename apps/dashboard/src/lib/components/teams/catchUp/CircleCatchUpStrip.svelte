<script lang="ts">
  import type { CatchUpLine } from "./catchUpLines";
  import Briefcase from "@lucide/svelte/icons/briefcase";
  import CheckCheck from "@lucide/svelte/icons/check-check";
  import CircleCheckBig from "@lucide/svelte/icons/circle-check-big";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { decodeUlidTime } from "@reintersect/database/ulid";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { analytics } from "$lib/analytics";
  import { useZero, useZeroQuery } from "$lib/components/zero";
  import MemorySourceMeta from "$lib/memory/MemorySourceMeta.svelte";
  import { useAppStartup } from "$lib/stores/appStartup.svelte";
  import { testIdProps } from "$lib/utils";
  import { catchUpFingerprint, selectCatchUpLines } from "./catchUpLines";
  import { useDismissedCatchUp } from "./dismissedCatchUp.svelte";

  const GROUP_ICONS: Partial<Record<CatchUpLine["kind"], typeof CheckCheck>> = {
    decision: CheckCheck,
    profile: Briefcase,
    work_state: Briefcase,
    commitment: CircleCheckBig,
  };

  interface Props {
    circleId: string | undefined;
    circleSlug: string;
    lastLookActivityId: string | null | undefined;
  }

  const { circleId, circleSlug, lastLookActivityId }: Props = $props();

  const startup = useAppStartup();
  const zero = useZero();
  const dismissedCatchUp = useDismissedCatchUp();

  const capturedVisits = new Set<string>();

  const firstVisit = $derived(lastLookActivityId === null);
  const afterMs = $derived(
    typeof lastLookActivityId === "string" ? decodeUlidTime(lastLookActivityId) : undefined,
  );
  const resolved = $derived(circleId !== undefined && (firstVisit || afterMs !== undefined));

  const coreQuery = useZeroQuery(() =>
    firstVisit && circleId !== undefined
      ? queries.memories.circleCore({ teamId: circleId })
      : undefined,
  );

  const memoriesQuery = useZeroQuery(() =>
    afterMs === undefined || circleId === undefined
      ? undefined
      : queries.memories.sinceLastLook({ afterMs, teamId: circleId }),
  );

  const activeQuery = $derived(firstVisit ? coreQuery : memoriesQuery);

  const lines = $derived.by(() => {
    if (!resolved) return [];

    const rows = activeQuery.current ?? [];

    return selectCatchUpLines({ circleSlug, core: firstVisit, nowMs: Date.now(), rows });
  });

  const heading = $derived(
    firstVisit ? m.circles_catch_up_first_visit_heading() : m.circles_catch_up_heading(),
  );
  const groups = $derived(
    lines.map((line) => ({ line, icon: GROUP_ICONS[line.kind] ?? Briefcase })),
  );
  const fingerprint = $derived(catchUpFingerprint(lines));
  const dismissed = $derived(
    circleId !== undefined && dismissedCatchUp.isDismissed(circleId, fingerprint),
  );
  const shown = $derived(
    resolved && activeQuery.error === undefined && lines.length > 0 && !dismissed,
  );

  const openLine = (line: CatchUpLine) => {
    if (circleId === undefined) return;

    analytics.capture("circle_catch_up_clicked", {
      target_circle_id: circleId,
      kind: line.kind,
      source: line.source,
    });
  };

  const dismiss = () => {
    if (circleId === undefined) return;

    dismissedCatchUp.dismiss(circleId, fingerprint);
    analytics.capture("circle_catch_up_dismissed", {
      target_circle_id: circleId,
      line_count: lines.length,
    });
  };

  $effect(() => {
    const userId = zero.context?.userId;
    if (userId === undefined) return;

    dismissedCatchUp.bindUser(userId);
  });

  $effect(() => {
    if (startup?.pending) return;
    if (circleId === undefined || lines.length === 0) return;

    const key = `${circleId}:${firstVisit ? "core" : (lastLookActivityId ?? "")}`;
    if (capturedVisits.has(key)) return;

    capturedVisits.add(key);
    const properties = {
      target_circle_id: circleId,
      line_count: lines.length,
      kinds: lines.map((line) => line.kind),
    };

    if (firstVisit) {
      analytics.capture("circle_core_facts_shown", properties);
      return;
    }

    analytics.capture("circle_catch_up_shown", properties);
  });
</script>

{#if shown}
  <section
    class="mt-3 rounded-xl border border-border/70 bg-muted/20 p-4"
    aria-label={heading}
    {...testIdProps("circleCatchUp")}
  >
    <div class="flex items-center gap-2">
      <h2 class="text-sm font-semibold leading-none tracking-tight text-foreground">{heading}</h2>
      <Button
        variant="ghost"
        size="icon"
        class="-my-1 -mr-1.5 ml-auto size-7 shrink-0 rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-offset-0"
        aria-label={m.common_actions_dismiss()}
        onclick={dismiss}
      >
        <X class="!size-3.5" aria-hidden="true" />
      </Button>
    </div>

    <div class="mt-5 flex flex-col gap-4">
      {#each groups as { line, icon } (line.label)}
        {@const GroupIcon = icon}
        <div>
          <h3
            class="flex items-center gap-1.5 text-[11px] font-medium uppercase leading-none tracking-wide text-muted-foreground"
          >
            <GroupIcon class="size-3.5 shrink-0" aria-hidden="true" />
            {line.label}
          </h3>
          <ul class="mt-1 flex flex-col gap-1">
            <li class="relative pl-5 text-[13px] leading-[1.45]">
              <span
                class="absolute left-[5px] top-[7px] size-1 rounded-full bg-muted-foreground/50"
                aria-hidden="true"
              ></span>
              {#if line.href === null}
                <span class="line-clamp-2 text-foreground">{line.text}</span>
              {:else}
                <a
                  href={line.href}
                  class="-mx-1.5 -my-0.5 line-clamp-2 rounded-md px-1.5 py-0.5 text-foreground underline decoration-muted-foreground/30 underline-offset-[3px] transition-colors hover:decoration-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onclick={() => openLine(line)}
                >
                  {line.text}
                </a>
              {/if}
              {#if line.sourceLabel !== null}
                <MemorySourceMeta kind="call" label={line.sourceLabel} class="mt-1 flex" />
              {/if}
            </li>
          </ul>
        </div>
      {/each}
    </div>
  </section>
{/if}
