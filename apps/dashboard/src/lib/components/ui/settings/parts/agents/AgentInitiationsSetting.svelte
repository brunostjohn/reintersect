<script lang="ts">
  import { Switch } from "@reintersect/ui";
  import { useAgentNoun } from "$lib/preferences";

  interface Props {
    enabled: boolean | undefined;
    pending: boolean;
    onChange: (enabled: boolean) => void;
  }

  const { enabled, pending, onChange }: Props = $props();

  const agentNoun = useAgentNoun();
</script>

{#if enabled !== undefined}
  <div class="mt-8 space-y-2">
    <span class="block text-sm font-medium text-muted-foreground">Conversations</span>
    <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
      <div class="flex items-center gap-4 px-4 py-4 sm:px-5">
        <label for="agent-initiations" class="min-w-0 flex-1 cursor-pointer select-none">
          <span class="block text-sm font-medium">
            Let your {agentNoun.lowerPlural} start conversations with you
          </span>
          <span class="mt-px block text-[13px] text-muted-foreground">
            One conversation on a morning when something you noted is due or about to expire.
          </span>
        </label>
        <Switch
          id="agent-initiations"
          class="shrink-0"
          checked={enabled}
          disabled={pending}
          onCheckedChange={onChange}
        />
      </div>
    </div>
  </div>
{/if}
