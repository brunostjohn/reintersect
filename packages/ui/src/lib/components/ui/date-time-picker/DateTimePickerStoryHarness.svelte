<script lang="ts">
  import { DateTimePicker } from "#lib/components/ui/date-time-picker/index.js";

  interface Props {
    initial?: number;
    disabled?: boolean;
  }

  const { initial, disabled = false }: Props = $props();

  // svelte-ignore state_referenced_locally -- the story seeds its value once
  let value = $state<Date | null>(initial === undefined ? null : new Date(initial));
</script>

<div class="min-h-96 bg-background p-4 text-foreground">
  <DateTimePicker
    {value}
    {disabled}
    minDate={new Date()}
    datePlaceholder="Pick a date"
    timeLabel="Time"
    onValueChange={(next) => (value = next)}
  />
</div>
