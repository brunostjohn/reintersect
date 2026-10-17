<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import { cn } from "@reintersect/ui/utils";
  import { Match } from "effect";
  import ClaudeCodeIcon from "$lib/components/ui/settings/parts/agents/ClaudeCodeIcon.svelte";
  import OpenAIIcon from "$lib/components/ui/settings/parts/agents/OpenAIIcon.svelte";

  interface Props {
    provider: ModelProvider;
    class?: string;
  }

  const { provider, class: className }: Props = $props();

  const Icon = $derived(
    Match.value(provider).pipe(
      Match.when("AnthropicClaudeCode", () => ClaudeCodeIcon),
      Match.when("OpenAICodex", () => OpenAIIcon),
      Match.exhaustive,
    ),
  );
</script>

<Icon class={cn("size-4 shrink-0 text-muted-foreground transition-colors", className)} />
