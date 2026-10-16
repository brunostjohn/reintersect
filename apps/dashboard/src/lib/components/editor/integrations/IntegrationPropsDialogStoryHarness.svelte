<script lang="ts">
  import type { IntegrationInsertOutcome } from "$lib/components/editor/adapters/integrationInsert";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Effect } from "effect";
  import { untrack } from "svelte";
  import { propsFormOf } from "$lib/components/editor/adapters/integrationPropsForm";
  import IntegrationPropsDialog from "./IntegrationPropsDialog.svelte";

  type StoryOutcome = "inserted" | "pending" | "failed" | "invalid";

  interface Props {
    schema: unknown;
    outcome: StoryOutcome;
    blockTitle?: string;
  }

  const { schema, outcome, blockTitle = "Go or no go" }: Props = $props();

  const queryClient = new QueryClient();
  const form = untrack(() => propsFormOf(schema));

  let result = $state("open");

  const insert = () =>
    Effect.suspend((): Effect.Effect<IntegrationInsertOutcome> => {
      if (outcome === "pending") return Effect.never;
      if (outcome === "failed") {
        return Effect.succeed({
          _tag: "Failed",
          message: "Acme Deploys didn't answer. Try again in a moment.",
        });
      }
      if (outcome === "invalid") {
        return Effect.succeed({
          _tag: "Invalid",
          message: "The app didn't accept some of these details.",
          issues: { question: "The app doesn't accept this value" },
        });
      }

      return Effect.succeed({
        _tag: "Inserted",
        attrs: {
          blockId: "block-story",
          appId: "app-story",
          blockType: "go-no-go",
          title: "Go or no go",
          summary: "Ship web 4211?",
        },
      });
    });
</script>

<QueryClientProvider client={queryClient}>
  <main class="min-h-screen bg-background p-6 text-foreground">
    <p class="text-sm text-muted-foreground" role="status">{result}</p>
    <IntegrationPropsDialog
      app={{ appId: "app-story", name: "Acme Deploys" }}
      {blockTitle}
      {form}
      {insert}
      onResult={(attrs) => {
        result = attrs ? `inserted ${attrs.blockId}` : "dismissed";
      }}
    />
  </main>
</QueryClientProvider>
