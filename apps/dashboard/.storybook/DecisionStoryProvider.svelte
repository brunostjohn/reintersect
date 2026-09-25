<script lang="ts">
  import type { Snippet } from "svelte";
  import type { PublishedDecisionRecord } from "$lib/components/teams/postView/types";
  import type { DecisionStoryState } from "$storybook/decisionFixtures.ts";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { setContext } from "svelte";
  import DecisionContent from "$lib/components/teams/postView/DecisionContent.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import {
    DECISION_STORY_REPLACEMENT,
    DECISION_STORY_RESOLVER,
    decisionStoryRecord,
  } from "$storybook/decisionFixtures.ts";

  interface Props {
    children?: Snippet;
    state: DecisionStoryState;
  }

  const { children, state }: Props = $props();

  const noOp = () => undefined;

  setIsPhoneContext();

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "resolved-decision-storybook",
    context: {
      memberId: DECISION_STORY_RESOLVER.id,
      orgId: "organization-resolved-decision-story",
      userId: DECISION_STORY_RESOLVER.user.id,
    },
    current: {},
    mutate: () => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "success" }),
    }),
    destroyView: () => undefined,
    materialize: (...args: [unknown, unknown, unknown, { decisionId?: string }?, string?]) => {
      const [, , , queryArgs, name] = args;
      if (name === "ai.executionPreview") {
        return {
          current: undefined,
          details: { type: "complete" },
          destroy: noOp,
          updateTTL: noOp,
        };
      }
      if (name === "decisions.nextForPost" && state === "successor-loading") {
        return {
          current: undefined,
          details: { type: "unknown" },
          destroy: noOp,
          updateTTL: noOp,
        };
      }
      if (name === "decisions.nextForPost" && state === "successor-error") {
        return {
          current: undefined,
          details: { type: "error", error: { name: "QueryError", message: "Unavailable" } },
          destroy: noOp,
          updateTTL: noOp,
        };
      }
      if (
        name === "people.person" ||
        name === "people.sharedCircles" ||
        name === "decisions.nextForPost"
      ) {
        const rows = {
          "people.person": DECISION_STORY_RESOLVER,
          "people.sharedCircles": [],
          "decisions.nextForPost": state === "superseded" ? DECISION_STORY_REPLACEMENT : undefined,
        };
        return {
          current: rows[name],
          details: { type: "complete" },
          destroy: noOp,
          updateTTL: noOp,
        };
      }
      if (state === "error") {
        return {
          current: undefined,
          details: { type: "error", error: { name: "QueryError", message: "Unavailable" } },
          destroy: noOp,
          updateTTL: noOp,
        };
      }

      if (state === "loading") {
        return {
          current: undefined,
          details: { type: "unknown" },
          destroy: noOp,
          updateTTL: noOp,
        };
      }

      return {
        current:
          queryArgs?.decisionId === DECISION_STORY_REPLACEMENT.id
            ? DECISION_STORY_REPLACEMENT
            : decisionStoryRecord(state),
        details: { type: "complete" },
        destroy: noOp,
        updateTTL: noOp,
      };
    },
  });
</script>

<Tooltip.Provider>
  <main class="min-h-screen bg-background px-4 py-16 text-foreground sm:px-8">
    {#if children}
      {@render children()}
    {:else}
      <div
        class="mx-auto max-w-2xl rounded-xl border bg-card px-4 pt-3.5 pb-1 [container-type:inline-size]"
      >
        <DecisionContent
          decision={decisionStoryRecord(state) as unknown as PublishedDecisionRecord}
          superseded={state === "superseded"}
        />
      </div>
    {/if}
  </main>
</Tooltip.Provider>
