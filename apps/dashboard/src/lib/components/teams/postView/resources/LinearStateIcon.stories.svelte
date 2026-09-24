<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import LinearStateIcon from "./LinearStateIcon.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Conversation/Linear state icon",
    parameters: { layout: "fullscreen" },
  });

  const STATES = [
    { stateType: "triage", label: "Triage", color: "#fc7840" },
    { stateType: "backlog", label: "Backlog", color: "#bec2c8" },
    { stateType: "unstarted", label: "Todo", color: "#e2e2e2" },
    { stateType: "started", label: "In Progress", color: "#f2c94c" },
    { stateType: "completed", label: "Done", color: "#5e6ad2" },
    { stateType: "canceled", label: "Canceled", color: "#95a2b3" },
    { stateType: "duplicate", label: "Duplicate", color: "#95a2b3" },
  ];

  const EXTREMES = [
    { stateType: "unstarted", label: "Linear's pale default Todo", color: "#e2e2e2" },
    { stateType: "started", label: "A near-black custom state", color: "#101014" },
    { stateType: "completed", label: "A very dark navy custom state", color: "#0d1b2a" },
    { stateType: "canceled", label: "Pure white", color: "#ffffff" },
  ];
</script>

{#snippet clamped()}
  <div class="flex flex-col gap-3 border-t border-border p-8">
    <p class="text-xs font-medium text-muted-foreground">
      Clamped to read against this card: the raw swatch, then the glyph
    </p>

    {#each EXTREMES as state (state.color)}
      <span class="flex items-center gap-2 text-[13px] leading-5 text-muted-foreground">
        <span
          class="size-3.5 shrink-0 rounded-full border border-border"
          style="background:{state.color}"
        ></span>
        <LinearStateIcon stateType={state.stateType} color={state.color} class="size-6" />
        {state.label}
        <code class="text-xs tabular-nums">{state.color}</code>
      </span>
    {/each}
  </div>
{/snippet}

{#snippet board(tinted: boolean)}
  <div class="flex flex-col gap-3 p-8">
    <p class="text-xs font-medium text-muted-foreground">
      {tinted ? "The colour Linear paints the state" : "Inherited from the label"}
    </p>

    {#each STATES as state (state.stateType)}
      <span class="flex items-center gap-1 text-[13px] leading-5 text-muted-foreground">
        <LinearStateIcon stateType={state.stateType} color={tinted ? state.color : null} />
        {state.label}
      </span>
    {/each}

    <span class="flex items-center gap-1 text-[13px] leading-5 text-muted-foreground">
      <LinearStateIcon stateType="in_review" />
      A state type this build does not draw
    </span>

    <div class="flex items-center gap-3">
      {#each STATES as state (state.stateType)}
        <LinearStateIcon
          stateType={state.stateType}
          color={tinted ? state.color : null}
          class="size-6"
        />
      {/each}
    </div>
  </div>
{/snippet}

<Story name="Light">
  <div class="bg-card text-foreground">
    {@render board(true)}
    {@render board(false)}
    {@render clamped()}
  </div>
</Story>

<Story name="Dark">
  <div class="dark bg-card text-foreground">
    {@render board(true)}
    {@render board(false)}
    {@render clamped()}
  </div>
</Story>
