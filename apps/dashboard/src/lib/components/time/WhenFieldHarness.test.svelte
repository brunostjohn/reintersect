<script lang="ts">
  import { Dropdown } from "@reintersect/ui";
  import { Duration } from "effect";
  import WhenField from "./WhenField.svelte";

  interface Props {
    now: () => number;
    onPick: (untilMs: number) => void;
    onPreset: (preset: string) => void;
  }

  const { now, onPick, onPreset }: Props = $props();

  let open = $state(true);
</script>

<Dropdown.Root bind:open>
  <Dropdown.Trigger>Snooze</Dropdown.Trigger>
  <Dropdown.Content>
    <WhenField
      max={Duration.days(30)}
      label="Snooze until"
      placeholder="in 2h, tomorrow 9am"
      tooFar="Pick a time in the next 30 days"
      {now}
    >
      {#snippet pick({ untilMs, content })}
        <Dropdown.Item onSelect={() => onPick(untilMs)}>{@render content()}</Dropdown.Item>
      {/snippet}

      <Dropdown.Item onSelect={() => onPreset("later")}>Later today</Dropdown.Item>
      <Dropdown.Item onSelect={() => onPreset("tomorrow")}>Tomorrow morning</Dropdown.Item>
    </WhenField>
  </Dropdown.Content>
</Dropdown.Root>

<output data-menu-open={open}></output>
