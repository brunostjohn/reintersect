<script lang="ts">
  import type { ModelProvider } from "@reintersect/database";
  import UserCheck from "@lucide/svelte/icons/user-check";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { Match } from "effect";
  import { providerDisplayName } from "$lib/components/ui/settings/parts/agents/providerRow";

  interface Props {
    provider: ModelProvider;
    onDone: () => void;
  }

  const { provider, onDone }: Props = $props();

  const site = $derived(
    Match.value(provider).pipe(
      Match.when("AnthropicClaudeCode", () => "claude.ai"), // i18n-ignore: domain name
      Match.when("OpenAICodex", () => "chatgpt.com"), // i18n-ignore: domain name
      Match.exhaustive,
    ),
  );
</script>

<div class="flex flex-col items-center gap-3 py-2 text-center" role="status">
  <div
    class="flex size-10 items-center justify-center rounded-full bg-muted text-foreground"
    aria-hidden="true"
  >
    <UserCheck class="size-5" />
  </div>
  <div class="space-y-1">
    <p class="text-sm font-medium">{m.settings_agents_connect_already_connected_title()}</p>
    <p class="mx-auto max-w-[38ch] text-[13px] text-muted-foreground">
      {m.settings_agents_connect_already_connected_body({
        provider: providerDisplayName(provider),
        site,
      })}
    </p>
  </div>
  <Button variant="outline" size="sm" class="mt-1" onclick={onDone}>
    {m.common_actions_done()}
  </Button>
</div>
