<script module lang="ts">
  const TIME_PLACEHOLDER = "––";

  const TIME_PARTS: ReadonlySet<string> = new Set(["hour", "minute"]);
</script>

<script lang="ts">
  import CalendarIcon from "@lucide/svelte/icons/calendar";
  import * as Picker from "@reintersect/ui/components/DateTimePicker";
  import { cn } from "@reintersect/ui/utils";
  import { Array, Option } from "effect";

  interface Props {
    id: string;
    value: Date | null;
    datePlaceholder: string;
    disabled: boolean;
    class?: string;
    onActivate: () => void;
  }

  const { id, value, datePlaceholder, disabled, class: className, onActivate }: Props = $props();

  const { locale } = Intl.DateTimeFormat().resolvedOptions();
  const { hourCycle } = new Intl.DateTimeFormat(locale, { hour: "numeric" }).resolvedOptions();
  const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
  const twelveHour = hourCycle === "h11" || hourCycle === "h12";
  const timeFormat = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: twelveHour ? undefined : "h23",
    hour12: twelveHour ? undefined : false,
  });

  const segments = $derived.by(() => {
    const parts = timeFormat.formatToParts(
      value ?? new Date(2000, 0, 1, Picker.DATE_TIME_DEFAULT_HOUR, 0),
    );
    const fromHour = Option.getOrElse(
      Array.findFirstIndex(parts, (part) => part.type === "hour"),
      () => 0,
    );

    return Array.map(Array.drop(parts, fromHour), (part) => ({
      part: part.type,
      text: value === null && TIME_PARTS.has(part.type) ? TIME_PLACEHOLDER : part.value,
    }));
  });
</script>

<div class={cn("flex flex-wrap items-center gap-2", className)}>
  <button
    {id}
    type="button"
    {disabled}
    aria-haspopup="dialog"
    class={Picker.DATE_TIME_TRIGGER_CLASS}
    onclick={onActivate}
  >
    <CalendarIcon class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
    <span class={cn(!value && "text-muted-foreground")}>
      {value ? dateFormat.format(value) : datePlaceholder}
    </span>
  </button>
  <div
    class={Picker.DATE_FIELD_INPUT_CLASS}
    data-date-field-input
    data-disabled={disabled || value === null ? "" : undefined}
  >
    {#each segments as { part, text }, index (`${part}-${index}`)}
      <span class={Picker.DATE_FIELD_SEGMENT_CLASS} data-segment={part}>{text}</span>
    {/each}
  </div>
</div>
