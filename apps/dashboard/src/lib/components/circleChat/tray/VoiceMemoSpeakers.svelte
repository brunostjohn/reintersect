<script module lang="ts">
  const MAX_FACES = 4;
</script>

<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { WhosThisScope } from "$lib/components/persons/types";
  import type { VoiceSpeakerView } from "./types";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import UserPen from "@lucide/svelte/icons/user-pen";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer, Dropdown, Tooltip, useIsPhone } from "@reintersect/ui";
  import { Array, Option, pipe } from "effect";
  import FaceStack from "$lib/components/circleChat/primitives/FaceStack.svelte";
  import PersonFace from "$lib/components/persons/PersonFace.svelte";
  import { countsAsPerson, oneVoicePerPerson } from "$lib/components/persons/voiceDisplay";
  import WhosThisPicker from "$lib/components/persons/WhosThisPicker.svelte";
  import WhosThisPrefetch from "$lib/components/persons/WhosThisPrefetch.svelte";
  import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";
  import { speakerLabel } from "./voiceMemoLabels";

  interface Props {
    speakers: ReadonlyArray<VoiceSpeakerView>;
    memoId: string | null;
    audience: WhosThisScope | null;
    canLabel: boolean;
    class?: string;
  }

  const { speakers, memoId, audience, canLabel, class: className }: Props = $props();

  const intent = usePrefetchIntent();
  const isPhone = useIsPhone();

  let group = $state<HTMLElement | null>(null);
  let trigger = $state<HTMLElement | null>(null);
  let chosen = $state.raw<VoiceSpeakerView | null>(null);
  let picking = $state.raw<VoiceSpeakerView | null>(null);
  let menuOpen = $state(false);
  let pickerOpen = $state(false);
  let pickerSession = $state(0);

  const labelable = $derived(canLabel && memoId !== null && audience !== null);
  const preloading = $derived(labelable && (intent.active || menuOpen || picking !== null));
  const [unrecognized, recognized] = $derived(
    Array.partition(oneVoicePerPerson(speakers), ({ state }) => countsAsPerson(state)),
  );
  const faces = $derived(Array.take(recognized, MAX_FACES));
  const hidden = $derived(Array.drop(recognized, MAX_FACES));
  const namedAs = $derived(
    pipe(
      Array.findFirst(speakers, ({ id }) => id === picking?.id),
      Option.filter(({ state }) => countsAsPerson(state)),
      Option.flatMap(({ personId, name, memberId, user }) =>
        personId === null || name === null
          ? Option.none()
          : Option.some({ personId, name, memberId, detail: null, user }),
      ),
      Option.getOrNull,
    ),
  );

  const unrecognizedLabel = (speaker: VoiceSpeakerView) =>
    speaker.state === "suggested" && speaker.name !== null
      ? m.voice_memos_might_be({ name: speaker.name })
      : speakerLabel(speaker);

  const captureGroup: Attachment<HTMLElement> = (node) => {
    group = node;

    return () => {
      group = null;
    };
  };

  const captureTrigger: Attachment<HTMLElement> = (node) => {
    trigger = node;

    return () => {
      trigger = null;
    };
  };

  const handOff = () => {
    if (chosen === null) return false;

    picking = chosen;
    chosen = null;
    pickerOpen = true;
    pickerSession += 1;

    return true;
  };

  const handOffFromMenu = (event: Event) => {
    if (handOff()) event.preventDefault();
  };

  const chooseFromSheet = (speaker: VoiceSpeakerView) => {
    chosen = speaker;
    menuOpen = false;
  };
</script>

{#snippet unrecognizedTrigger(props: Record<string, unknown>)}
  <button
    {...props}
    type="button"
    class="group/unrecognized -mx-1.5 inline-flex h-6 shrink-0 items-center gap-1.5 rounded-md px-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none data-[state=open]:bg-muted/50 data-[state=open]:text-foreground"
    data-voice-memo-unrecognized=""
    {@attach captureTrigger}
    {@attach intent.attach}
  >
    <UserPen
      class="size-4 shrink-0 transition-colors group-hover/unrecognized:text-foreground"
      aria-hidden="true"
    />
    {m.voice_memos_unrecognized({ count: unrecognized.length })}
    <ChevronDown class="size-3 shrink-0" aria-hidden="true" />
  </button>
{/snippet}

<!-- biome-ignore lint/a11y/useSemanticElements: a read-only group of voices, not form controls a fieldset would hold -->
<div
  class={cn("flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1", className)}
  role="group"
  aria-label={m.voice_memos_voices_label()}
  data-voice-memo-speakers=""
  {@attach captureGroup}
>
  {#if faces.length > 0}
    <div class="flex h-6 items-center">
      <FaceStack {faces} key={(speaker) => speaker.id} size="sm" overflow={hidden.length}>
        {#snippet face(speaker)}
          <Tooltip.Root delayDuration={300}>
            <Tooltip.Trigger>
              {#snippet child({ props })}
                <span
                  {...props}
                  class={cn("flex size-full", speaker.state === "probable" && "opacity-70")}
                  role="img"
                  aria-label={speakerLabel(speaker)}
                  data-voice-memo-face={speaker.state}
                >
                  <PersonFace person={speaker} sizes="20px" class="size-full" />
                </span>
              {/snippet}
            </Tooltip.Trigger>
            <Tooltip.Content>{speakerLabel(speaker)}</Tooltip.Content>
          </Tooltip.Root>
        {/snippet}
      </FaceStack>
      {#each hidden as speaker (speaker.id)}
        <span class="sr-only">{speakerLabel(speaker)}</span>
      {/each}
    </div>
  {/if}

  {#if unrecognized.length > 0 && labelable && isPhone.current}
    <Drawer.Root bind:open={menuOpen}>
      <Drawer.Trigger>
        {#snippet child({ props })}
          {@render unrecognizedTrigger(props)}
        {/snippet}
      </Drawer.Trigger>

      <Drawer.Content class="max-h-[85dvh]" onClosed={handOff}>
        <Drawer.Title class="px-5 pt-3 pb-1 text-[13px] font-medium">
          {m.voice_memos_unrecognized_title()}
        </Drawer.Title>
        <ul
          class="min-h-0 overflow-y-auto overscroll-contain px-2 pb-[max(1rem,env(safe-area-inset-bottom))]"
        >
          {#each unrecognized as speaker (speaker.id)}
            <li>
              <button
                type="button"
                class="flex min-h-11 w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left text-base leading-6 text-primary outline-none transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                onclick={() => chooseFromSheet(speaker)}
                data-voice-memo-sheet-voice=""
              >
                <span class="flex h-6 shrink-0 items-center" aria-hidden="true">
                  <PersonFace
                    person={speaker}
                    number={speaker.number}
                    sizes="20px"
                    class={cn("size-5", speaker.state === "suggested" && "opacity-70")}
                  />
                </span>
                <span class="min-w-0 flex-1 [overflow-wrap:anywhere]">
                  {unrecognizedLabel(speaker)}
                </span>
              </button>
            </li>
          {/each}
        </ul>
      </Drawer.Content>
    </Drawer.Root>
  {:else if unrecognized.length > 0 && labelable}
    <Dropdown.Root bind:open={menuOpen}>
      <Dropdown.Trigger>
        {#snippet child({ props })}
          {@render unrecognizedTrigger(props)}
        {/snippet}
      </Dropdown.Trigger>

      <Dropdown.Content
        align="end"
        sideOffset={6}
        class="min-w-44"
        onCloseAutoFocus={handOffFromMenu}
      >
        {#each unrecognized as speaker (speaker.id)}
          <Dropdown.Item class="gap-2" onSelect={() => (chosen = speaker)}>
            <span class="flex shrink-0" aria-hidden="true">
              <PersonFace
                person={speaker}
                number={speaker.number}
                sizes="16px"
                class={cn("size-4", speaker.state === "suggested" && "opacity-70")}
              />
            </span>
            {unrecognizedLabel(speaker)}
          </Dropdown.Item>
        {/each}
      </Dropdown.Content>
    </Dropdown.Root>
  {:else if unrecognized.length > 0}
    <span class="text-xs text-muted-foreground" data-voice-memo-unrecognized="">
      {m.voice_memos_unrecognized({ count: unrecognized.length })}
    </span>
  {/if}
</div>

{#if preloading && audience !== null}
  <WhosThisPrefetch {audience} />
{/if}

{#if picking && labelable && memoId !== null && audience !== null}
  {#key pickerSession}
    <WhosThisPicker
      open={pickerOpen}
      anchor={trigger ?? group}
      {audience}
      action={{
        kind: "label",
        target: { kind: "memoSpeaker", memoId, speakerId: picking.id },
        number: picking.number,
      }}
      {namedAs}
      onclose={() => (pickerOpen = false)}
    />
  {/key}
{/if}
