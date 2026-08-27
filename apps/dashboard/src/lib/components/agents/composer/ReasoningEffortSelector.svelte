<script lang="ts">
  import type { ReasoningEffort } from "@reintersect/effect/schema";
  import { Button, Dropdown, Separator } from "@reintersect/ui/components";
  import { Match } from "effect";

  interface Props {
    efforts: readonly ReasoningEffort[] | undefined;
    selectedEffort: ReasoningEffort | undefined;
    disabled: boolean;
    onChange: (checked: boolean, reasoningEffort: ReasoningEffort) => void;
  }

  const { efforts, selectedEffort, disabled, onChange }: Props = $props();

  let effortMenuOpen = $state(false);

  const reasoningEffortToLabel = Match.type<ReasoningEffort>().pipe(
    Match.when(Match.is("low"), () => "Low"),
    Match.when(Match.is("medium"), () => "Medium"),
    Match.when(Match.is("high"), () => "High"),
    Match.when(Match.is("xhigh"), () => "Extra High"),
    Match.when(Match.is("max"), () => "Max"),
    Match.exhaustive,
  );
</script>

{#if efforts?.length}
  <Separator orientation="vertical" class="h-4 shrink-0" />
  <Dropdown.Root bind:open={effortMenuOpen}>
    <Dropdown.Trigger>
      {#snippet child({ props })}
        <Button {...props} {disabled} variant="ghost" class="shrink-0 rounded-full bg-transparent">
          {#if selectedEffort}
            {reasoningEffortToLabel(selectedEffort)}
          {/if}
        </Button>
      {/snippet}
    </Dropdown.Trigger>
    {#if effortMenuOpen}
      <Dropdown.Content>
        <Dropdown.Group>
          <Dropdown.GroupHeading>Reasoning Effort</Dropdown.GroupHeading>
          <Dropdown.Separator />
          {#each efforts as reasoningEffort (reasoningEffort)}
            <Dropdown.CheckboxItem
              checked={reasoningEffort === selectedEffort}
              onCheckedChange={(checked: boolean) => onChange(checked, reasoningEffort)}
            >
              {reasoningEffortToLabel(reasoningEffort)}
            </Dropdown.CheckboxItem>
          {/each}
        </Dropdown.Group>
      </Dropdown.Content>
    {/if}
  </Dropdown.Root>
{/if}
