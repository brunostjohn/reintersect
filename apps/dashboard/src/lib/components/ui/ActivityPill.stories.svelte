<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ActivityPill from "./ActivityPill.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/UI/Activity pill",
    component: ActivityPill,
    parameters: { layout: "centered" },
  });
</script>

<script lang="ts">
  interface PillOptions {
    direction: "above" | "below";
    text: string;
    label: string;
    inline?: boolean;
    busy?: boolean;
  }

  const noop = () => {};
</script>

{#snippet pill(options: PillOptions)}
  <ActivityPill
    direction={options.direction}
    label={options.label}
    inline={options.inline}
    busy={options.busy}
    onclick={noop}
  >
    {options.text}
  </ActivityPill>
{/snippet}

<Story asChild name="Neutral new activity">
  {@render pill({ direction: "below", text: "New activity", label: "Show new activity" })}
</Story>

<Story asChild name="Compact inline unread above">
  {@render pill({
    direction: "above",
    text: "1",
    label: "1 unread, jump to first unread reply",
    inline: true,
  })}
</Story>

<Story asChild name="Light mode inline unread" parameters={{ darkMode: { current: "light" } }}>
  {@render pill({
    direction: "below",
    text: "3 unread",
    label: "3 unread, jump to first unread reply",
    inline: true,
  })}
</Story>

<Story asChild name="Compact inline unread below">
  {@render pill({
    direction: "below",
    text: "1",
    label: "1 unread, jump to first unread reply",
    inline: true,
  })}
</Story>

<Story asChild name="Desktop 29 unread">
  {@render pill({
    direction: "above",
    text: "29 unread",
    label: "29 unread, jump to first unread reply",
    inline: true,
  })}
</Story>

<Story asChild name="Busy loading">
  {@render pill({
    direction: "below",
    text: "3 unread",
    label: "3 unread, jump to first unread reply",
    inline: true,
    busy: true,
  })}
</Story>

<Story asChild name="Empty state">
  <p class="text-sm text-muted-foreground">No activity indicator is rendered.</p>
</Story>

<Story asChild name="Error state">
  <p class="text-sm text-muted-foreground">
    The activity indicator stays hidden when activity is unavailable.
  </p>
</Story>
