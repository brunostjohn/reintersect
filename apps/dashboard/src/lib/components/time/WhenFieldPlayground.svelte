<script module lang="ts">
  export type WhenStorySite = "snooze" | "remind" | "status";

  export const WHEN_STORY_NOW = new Date(2026, 9, 12, 14, 17).getTime();
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { m } from "@reintersect/copy/messages";
  import {
    ACTIVITY_SNOOZE_MAX_MS,
    MEMBER_STATUS_DURATIONS,
    MEMBER_STATUS_UNTIL_MAX,
  } from "@reintersect/effect/schema";
  import { Button, Dropdown } from "@reintersect/ui";
  import { FOLLOW_UP_MAX_HORIZON } from "@reintersect/zero/mutations";
  import { SNOOZE_PRESETS } from "$lib/components/activity/activityReasons";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { STATUS_DURATION_LABELS } from "$lib/presence/memberStatus";
  import WhenField from "./WhenField.svelte";
  import { formatWhen } from "./whenTime";

  interface Props {
    site?: WhenStorySite;
    initialText?: string;
    theme?: StoryTheme;
  }

  const { site = "snooze", initialText = "", theme = "dark" }: Props = $props();

  const SITES = {
    snooze: {
      trigger: "Snooze",
      max: ACTIVITY_SNOOZE_MAX_MS,
      label: m.activity_snooze_input_label(),
      placeholder: m.activity_snooze_input_placeholder(),
      tooFar: m.activity_snooze_too_far(),
      presets: SNOOZE_PRESETS.map(({ preset, label }) => ({ key: preset, label: label() })),
    },
    remind: {
      trigger: "Remind me about this",
      max: FOLLOW_UP_MAX_HORIZON,
      label: m.dm_extras_follow_up_input_label(),
      placeholder: m.dm_extras_follow_up_input_placeholder(),
      tooFar: m.dm_extras_follow_up_too_far(),
      presets: SNOOZE_PRESETS.filter(({ preset }) => preset !== "untilReply").map(
        ({ preset, label }) => ({ key: preset, label: label() }),
      ),
    },
    status: {
      trigger: "Do not disturb",
      max: MEMBER_STATUS_UNTIL_MAX,
      label: m.member_status_until_input_label(),
      placeholder: m.member_status_until_input_placeholder(),
      tooFar: m.member_status_until_too_far(),
      presets: MEMBER_STATUS_DURATIONS.map((duration) => ({
        key: duration,
        label: STATUS_DURATION_LABELS[duration],
      })),
    },
  };

  const config = $derived(SITES[site]);

  let open = $state(true);
  let picked = $state<string | null>(null);
</script>

<PrimitiveStoryFrame {theme} width="narrow">
  <div class="flex flex-col items-start gap-3 px-4" data-when-story="">
    <p class="text-xs text-muted-foreground">{picked ?? "Nothing picked yet"}</p>

    <Dropdown.Root bind:open>
      <Dropdown.Trigger>
        {#snippet child({ props })}
          <Button {...props} variant="outline" size="sm">{config.trigger}</Button>
        {/snippet}
      </Dropdown.Trigger>
      <Dropdown.Content align="start">
        <WhenField
          max={config.max}
          label={config.label}
          placeholder={config.placeholder}
          tooFar={config.tooFar}
          {initialText}
          now={() => WHEN_STORY_NOW}
        >
          {#snippet pick({ untilMs, content })}
            <Dropdown.Item
              onSelect={() => (picked = `Typed: ${formatWhen(untilMs, WHEN_STORY_NOW)}`)}
            >
              {@render content()}
            </Dropdown.Item>
          {/snippet}

          {#each config.presets as preset (preset.key)}
            <Dropdown.Item onSelect={() => (picked = `Preset: ${preset.label}`)}>
              {preset.label}
            </Dropdown.Item>
          {/each}
        </WhenField>
      </Dropdown.Content>
    </Dropdown.Root>
  </div>
</PrimitiveStoryFrame>
