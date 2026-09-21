<script lang="ts">
  import { setContext } from "svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import TypingIndicatorsDevToolsPanel from "./TypingIndicatorsDevToolsPanel.svelte";
  import TypingIndicatorsDevToolsRuntime from "./TypingIndicatorsDevToolsRuntime.svelte";

  interface Props {
    state?: "loading" | "error" | "empty" | "populated";
    workspaceKey?: string;
    panelOpen?: boolean;
  }

  const { state = "populated", workspaceKey = "workspace", panelOpen = true }: Props = $props();

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "typing-devtools-story",
    get context() {
      return { memberId: "self", orgId: workspaceKey, userId: "self-user" };
    },
    current: {},
    destroyView: () => undefined,
    materialize: () => ({
      get current() {
        if (state !== "populated") return [];
        return [
          { id: "self", user: { firstName: "You", lastName: "" } },
          { id: "alex", user: { firstName: "Alex", lastName: "Morgan" } },
          { id: "jordan", user: { firstName: "Jordan", lastName: "Lee" } },
        ];
      },
      get details() {
        if (state === "loading") return { type: "unknown" };
        if (state === "error") {
          return { type: "error", error: { name: "QueryError", message: "Unavailable" } };
        }
        return { type: "complete" };
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<TypingIndicatorsDevToolsRuntime />
{#if panelOpen}
  <TypingIndicatorsDevToolsPanel />
{/if}
