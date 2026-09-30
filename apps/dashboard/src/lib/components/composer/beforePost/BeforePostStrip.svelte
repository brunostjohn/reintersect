<script lang="ts">
  import type { SearchSettled, SettledDecisionCitation } from "@reintersect/backend/schema";
  import type { BeforePostState } from "./useBeforePost.svelte";
  import Brain from "@lucide/svelte/icons/brain";
  import Users from "@lucide/svelte/icons/users";
  import X from "@lucide/svelte/icons/x";
  import { m } from "@reintersect/copy/messages";
  import { personPath } from "@reintersect/effect/schema";
  import { analytics } from "$lib/analytics";
  import AvatarWrapper from "$lib/components/ui/AvatarWrapper.svelte";
  import { testIdProps } from "$lib/utils";
  import SettledCallDecisionRow from "./SettledCallDecisionRow.svelte";
  import SettledDecisionRow from "./SettledDecisionRow.svelte";

  interface Props {
    targetCircleId: string | undefined;
    settled: SearchSettled | null;
    state: BeforePostState;
    query: string;
    ondismiss: () => void;
  }

  const { targetCircleId, settled, state: settledState, query, ondismiss }: Props = $props();

  const DECISION_LIMIT = 3;
  const OWNER_LIMIT = 2;
  const capturedQueries = new Set<string>();

  let decisionsDismissed = $state(false);
  let peopleDismissed = $state(false);

  const decisions = $derived(
    decisionsDismissed ? [] : (settled?.decisions.slice(0, DECISION_LIMIT) ?? []),
  );
  const people = $derived(peopleDismissed ? [] : (settled?.owners.slice(0, OWNER_LIMIT) ?? []));
  const shown = $derived(settledState === "populated" && decisions.length + people.length > 0);

  const decisionKey = (decision: SettledDecisionCitation) =>
    decision.kind === "call" ? decision.memoryId : decision.decisionId;

  const trackOpen = (kind: "decision" | "owner") =>
    analytics.capture("before_post_clicked", { target_circle_id: targetCircleId, kind });

  const dismissSection = (section: "decisions" | "owners") => {
    analytics.capture("before_post_dismissed", {
      target_circle_id: targetCircleId,
      section,
      decision_count: decisions.length,
      owner_count: people.length,
    });

    if (section === "decisions") decisionsDismissed = true;
    if (section === "owners") peopleDismissed = true;
    if (!shown) ondismiss();
  };

  $effect(() => {
    if (!shown || capturedQueries.has(query)) return;

    capturedQueries.add(query);
    analytics.capture("before_post_shown", {
      target_circle_id: targetCircleId,
      decision_count: decisions.length,
      owner_count: people.length,
    });
  });
</script>

{#snippet dismissButton(section: "decisions" | "owners", label: string, testId: string)}
  <button
    type="button"
    {...testIdProps(testId)}
    class="-my-1 -mr-1 ml-auto inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    aria-label={label}
    onclick={() => dismissSection(section)}
  >
    <X class="size-3.5" />
  </button>
{/snippet}

{#if shown}
  <div
    {...testIdProps("beforePostStrip")}
    class="mt-2 flex w-full flex-col gap-3 px-2 animate-in fade-in-0 slide-in-from-bottom-1 duration-150 motion-reduce:animate-none"
  >
    {#if decisions.length > 0}
      <section aria-label={m.composer_before_post_settled()}>
        <div class="flex items-center gap-1.5">
          <Brain class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 class="text-xs font-medium text-muted-foreground">
            {m.composer_before_post_settled()}
          </h2>
          {@render dismissButton(
            "decisions",
            m.composer_before_post_settled_dismiss(),
            "beforePostDismissDecisions",
          )}
        </div>
        <ul class="-mx-2 mt-1 flex flex-col @container">
          {#each decisions as decision (decisionKey(decision))}
            <li class="min-w-0">
              {#if decision.kind === "call"}
                <SettledCallDecisionRow citation={decision} onopen={() => trackOpen("decision")} />
              {:else}
                <SettledDecisionRow citation={decision} onopen={() => trackOpen("decision")} />
              {/if}
            </li>
          {/each}
        </ul>
      </section>
    {/if}

    {#if people.length > 0}
      <section aria-label={m.composer_before_post_people()}>
        <div class="flex items-center gap-1.5">
          <Users class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <h2 class="text-xs font-medium text-muted-foreground">
            {m.composer_before_post_people()}
          </h2>
          {@render dismissButton(
            "owners",
            m.composer_before_post_people_dismiss(),
            "beforePostDismissPeople",
          )}
        </div>
        <ul class="-mx-2 mt-1 flex flex-col">
          {#each people as person (person.memberId)}
            <li class="min-w-0">
              <a
                href={personPath({ personId: person.memberId })}
                class="flex min-w-0 items-start gap-2 rounded-md px-2 py-1.5 transition-colors duration-150 hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onclick={() => trackOpen("owner")}
              >
                <AvatarWrapper
                  sizes="20px"
                  memberId={person.memberId}
                  class="mt-0.5 size-5 shrink-0"
                />
                <span class="min-w-0">
                  <span class="block text-[13px] font-medium leading-snug text-foreground">
                    {person.name}
                  </span>
                  <span class="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">
                    {person.fact}
                  </span>
                </span>
              </a>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
{/if}
