<script lang="ts">
  import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
  import { m } from "@reintersect/copy/messages";
  import { CIRCLE_STATUS_ICONS } from "@reintersect/effect/schema";
  import { COMPACT_MENU_CONTENT_CLASS, cn, Popover } from "@reintersect/ui";
  import { Array, Number, Option } from "effect";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import StatusIcon from "./StatusIcon.svelte";
  import { STATUS_ICONS, statusIconFrom } from "./statusIcons";

  const GRID_COLUMNS = 8;
  const CHOICES: ReadonlyArray<CircleStatusIcon | null> = [null, ...CIRCLE_STATUS_ICONS];
  const STEPS: Record<string, (index: number) => number> = {
    ArrowRight: (index) => index + 1,
    ArrowLeft: (index) => index - 1,
    ArrowDown: (index) => (index === 0 ? 1 : index + GRID_COLUMNS),
    ArrowUp: (index) => (index <= GRID_COLUMNS ? 0 : index - GRID_COLUMNS),
    Home: () => 0,
    End: () => CHOICES.length - 1,
  };
  const TILE_CLASS =
    "flex items-center rounded-lg text-primary/75 outline-none transition-colors hover:bg-muted/50 hover:text-primary focus-visible:ring-2 focus-visible:ring-ring aria-checked:bg-muted aria-checked:text-primary";

  interface Props {
    phase: ConversationPhase;
    icon: string | null;
    label: string;
    open?: boolean;
    class?: string;
    onselect: (icon: CircleStatusIcon | null) => void;
  }

  let { phase, icon, label, open = $bindable(false), class: className, onselect }: Props = $props();

  let choices = $state<HTMLElement | null>(null);

  const selected = $derived(Option.getOrNull(statusIconFrom(icon)));
  const selectedIndex = $derived(Math.max(0, CHOICES.indexOf(selected)));

  const tiles = () =>
    Array.fromIterable(choices?.querySelectorAll<HTMLElement>("[data-icon-choice]") ?? []);

  const focusChoice = (index: number) => {
    tiles()[index]?.focus();
  };

  const choose = (choice: CircleStatusIcon | null) => {
    open = false;

    if (choice !== selected) onselect(choice);
  };

  const handleKeydown = (event: KeyboardEvent) => {
    const step = STEPS[event.key];

    if (step === undefined) return;

    event.preventDefault();

    const { activeElement } = document;
    const current = activeElement instanceof HTMLElement ? tiles().indexOf(activeElement) : -1;

    focusChoice(
      Number.clamp(step(Math.max(0, current)), { minimum: 0, maximum: CHOICES.length - 1 }),
    );
  };
</script>

<Popover.Root bind:open>
  <Popover.Trigger>
    {#snippet child({ props })}
      <button
        {...props}
        type="button"
        aria-label={m.circle_chat_settings_icon_change({ label })}
        class={cn(
          "flex size-7 shrink-0 items-center justify-center rounded-md outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-muted",
          className,
        )}
        data-status-icon-trigger=""
      >
        <StatusIcon {phase} {icon} />
      </button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content
    align="start"
    sideOffset={6}
    class={cn(COMPACT_MENU_CONTENT_CLASS, "p-1.5")}
    onOpenAutoFocus={(event) => {
      event.preventDefault();
      focusChoice(selectedIndex);
    }}
  >
    <div
      bind:this={choices}
      role="radiogroup"
      tabindex="-1"
      aria-label={m.circle_chat_settings_icon_picker()}
      onkeydown={handleKeydown}
      data-status-icon-picker=""
    >
      <button
        type="button"
        role="radio"
        aria-checked={selected === null}
        tabindex={selectedIndex === 0 ? 0 : -1}
        class={cn(TILE_CLASS, "h-8 w-full gap-2 px-2 text-xs")}
        onclick={() => choose(null)}
        data-icon-choice="phase"
      >
        <PhaseGlyph {phase} class="size-4" />
        {m.circle_chat_settings_icon_phase({ phase: phaseLabel(phase) })}
      </button>

      <div class="mx-1 my-1.5 h-px bg-card-foreground/10"></div>

      <div class="grid grid-cols-8 gap-0.5">
        {#each CIRCLE_STATUS_ICONS as name, index (name)}
          {@const entry = STATUS_ICONS[name]}
          <button
            type="button"
            role="radio"
            aria-checked={selected === name}
            aria-label={entry.label()}
            title={entry.label()}
            tabindex={selectedIndex === index + 1 ? 0 : -1}
            class={cn(TILE_CLASS, "size-8 justify-center")}
            onclick={() => choose(name)}
            data-icon-choice={name}
          >
            <entry.component class="size-4" aria-hidden="true" />
          </button>
        {/each}
      </div>
    </div>
  </Popover.Content>
</Popover.Root>
