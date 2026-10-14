<script lang="ts">
  import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
  import type { Attachment } from "svelte/attachments";
  import type { NewCircleStatus } from "./statusSet";
  import { m } from "@reintersect/copy/messages";
  import { ConversationPhaseSchema, LOOP_PHASES } from "@reintersect/effect/schema";
  import { Button, Select } from "@reintersect/ui";
  import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
  import { Schema } from "effect";
  import { untrack } from "svelte";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import PhaseGlyph from "$lib/components/circleChat/primitives/PhaseGlyph.svelte";
  import { phaseLabel } from "$lib/components/circleChat/primitives/statusLabel";
  import StatusIconPicker from "./StatusIconPicker.svelte";
  import { checkNewStatus, NewStatusCheck } from "./statusSet";

  interface Props {
    phase: ConversationPhase;
    takenLabels: ReadonlyArray<string>;
    oncreate: (status: NewCircleStatus) => void;
    oncancel: () => void;
  }

  const { phase: initialPhase, takenLabels, oncreate, oncancel }: Props = $props();

  const messageId = $props.id();

  let draft = $state("");
  let phase = $state<ConversationPhase>(untrack(() => initialPhase));
  let icon = $state<CircleStatusIcon | null>(null);

  const check = $derived(checkNewStatus({ draft, takenLabels }));
  const problem = $derived(
    NewStatusCheck.$match(check, {
      Empty: () => null,
      Ready: () => null,
      Taken: ({ label }) => m.circle_chat_settings_status_new_taken({ label }),
    }),
  );
  const motion = $derived({ duration: prefersReducedMotion.current ? 0 : 120 });

  const choosePhase = (value: string) => {
    if (Schema.is(ConversationPhaseSchema)(value)) phase = value;
  };

  const save = (event: SubmitEvent) => {
    event.preventDefault();

    if (NewStatusCheck.$is("Ready")(check)) oncreate({ phase, label: check.label, icon });
  };

  const handleKeydown = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;

    event.preventDefault();
    oncancel();
  };

  const focusOnMount: Attachment<HTMLInputElement> = (node) => {
    const frame = requestAnimationFrame(() => node.focus({ preventScroll: true }));

    return () => cancelAnimationFrame(frame);
  };
</script>

<form
  class="@container/new-status pb-1.5 pt-0.5"
  aria-label={m.circle_chat_settings_status_new()}
  onsubmit={save}
  data-new-status-editor=""
  in:fade={motion}
>
  <div
    class="grid grid-cols-[minmax(0,1fr)] gap-y-1 @md/new-status:grid-cols-[minmax(0,1fr)_auto] @md/new-status:gap-x-3"
  >
    <div class="flex h-9 min-w-0 items-center gap-2">
      <StatusIconPicker
        {phase}
        {icon}
        label={NewStatusCheck.$is("Ready")(check) ? check.label : m.circle_chat_settings_status_new()}
        onselect={(next) => (icon = next)}
      />
      <input
        {@attach focusOnMount}
        bind:value={draft}
        type="text"
        maxlength={CONVERSATION_TITLE_MAX_LENGTH}
        aria-label={m.circle_chat_settings_status_new_name()}
        aria-invalid={problem !== null}
        aria-describedby={messageId}
        placeholder={m.circle_chat_settings_status_name()}
        autocomplete="off"
        enterkeyhint="done"
        spellcheck="false"
        onkeydown={handleKeydown}
        class="h-8 min-w-0 flex-1 text-ellipsis rounded-md border border-input bg-background px-2 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[invalid=true]:border-destructive/60 aria-[invalid=true]:focus-visible:ring-destructive/40 max-md:text-base"
      >
    </div>

    <p
      id={messageId}
      class="min-h-4 truncate pl-9 text-xs leading-4 text-destructive @md/new-status:col-start-1 @md/new-status:row-start-2"
      title={problem ?? undefined}
      aria-live="polite"
    >
      {problem}
    </p>

    <div
      class="flex items-center gap-2 pl-9 pt-1 @md/new-status:col-start-2 @md/new-status:row-start-1 @md/new-status:pl-0 @md/new-status:pt-0"
    >
      <Select.Root type="single" value={phase} onValueChange={choosePhase}>
        <Select.Trigger
          aria-label={m.circle_chat_settings_status_new_step()}
          class="h-8 w-auto shrink-0 gap-1.5 px-2.5 text-[13px] focus:ring-offset-0"
        >
          <PhaseGlyph {phase} />
          {phaseLabel(phase)}
        </Select.Trigger>
        <Select.Content>
          {#each LOOP_PHASES as option (option)}
            <Select.Item value={option} label={phaseLabel(option)}>
              <PhaseGlyph phase={option} />
              {phaseLabel(option)}
            </Select.Item>
          {/each}
        </Select.Content>
      </Select.Root>
      <div class="ml-auto flex items-center gap-1">
        <Button type="button" variant="ghost" class="h-8 px-3 text-[13px]" onclick={oncancel}>
          {m.common_actions_cancel()}
        </Button>
        <Button
          type="submit"
          variant="secondary"
          class="h-8 px-3 text-[13px]"
          disabled={!NewStatusCheck.$is("Ready")(check)}
        >
          {m.common_actions_save()}
        </Button>
      </div>
    </div>
  </div>
</form>
