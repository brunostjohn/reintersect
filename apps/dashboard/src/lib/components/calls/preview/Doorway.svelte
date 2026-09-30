<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CallMediaChoice, CallMeta } from "$lib/components/calls/types";
  import type { DoorwayMedia, DoorwayPerson } from "./types";
  import { cn, FacehashAvatar, Tooltip } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import StatusStrip from "$lib/components/calls/stage/StatusStrip.svelte";
  import DoorwayBar from "./DoorwayBar.svelte";
  import { hardwareHint } from "./doorwayCopy";
  import PreviewTile from "./PreviewTile.svelte";
  import RoomBackdrop from "./RoomBackdrop.svelte";

  interface Props {
    meta: CallMeta;
    callTitle: string | null;
    people: readonly DoorwayPerson[];
    line: string;
    media: DoorwayMedia | null;
    onMediaChange: (choice: CallMediaChoice) => void;
    onsubmit?: (event: SubmitEvent) => void;
    brand?: Snippet;
    fields?: Snippet;
    action?: Snippet;
    lead?: Snippet;
    aside?: Snippet;
    overlay?: Snippet;
    class?: string;
  }

  const {
    meta,
    callTitle,
    people,
    line,
    media,
    onMediaChange,
    onsubmit,
    brand,
    fields,
    action,
    lead,
    aside,
    overlay,
    class: className,
  }: Props = $props();

  const chipMeta = $derived<CallMeta>(
    callTitle === null
      ? meta
      : { ...meta, conversationTitle: callTitle, subtitle: meta.conversationTitle },
  );
  const roomTitle = $derived(callTitle ?? meta.conversationTitle);
  const hint = $derived(
    media === null
      ? null
      : hardwareHint(
          media.permissionDenied,
          media.devices.audioinput.length + media.devices.videoinput.length,
        ),
  );
  const cameraOn = $derived(media?.choice.cam === true);
  const roomShown = $derived(media === null || people.length === 0);
  const presenceCentred = $derived(brand === undefined && roomShown);
  const faces = $derived(people.slice(0, 3));
</script>

{#snippet brandItem()}
  <div class="flex shrink-0 items-center">{@render brand?.()}</div>
{/snippet}

{#snippet presence()}
  <div
    class={cn(
      "flex max-w-full shrink-0 items-center gap-2 text-foreground @3xl/doorway:text-muted-foreground",
      presenceCentred && "@3xl/doorway:mx-auto",
    )}
    role="status"
    aria-live="polite"
  >
    {#if faces.length > 0 && media !== null}
      <span class="-m-px flex shrink-0 @3xl/doorway:hidden">
        {#each faces as person, index (person.identity)}
          <span
            class:doorway-face-cut={index < faces.length - 1}
            class="relative size-[22px] shrink-0 p-px {index === 0 ? '' : '-ml-2'}"
          >
            <FacehashAvatar
              id={person.memberId ?? person.identity}
              name={person.name}
              imageUrl={person.kind === "member" ? person.image : null}
              srcset={person.kind === "member" ? buildAvatarSrcset(person) : undefined}
              sizes="20px"
              class="size-5"
            />
          </span>
        {/each}
      </span>
    {/if}

    <span class="[text-wrap:balance]">{line}</span>
  </div>
{/snippet}

<Tooltip.Provider>
  <div
    class={cn(
      "@container/doorway relative isolate grid size-full min-h-0 grid-cols-1 grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden bg-background text-foreground",
      className,
    )}
  >
    <header
      class="relative col-start-1 row-start-1 p-3 [text-shadow:0_1px_3px_hsl(var(--background)/0.9)] @3xl/doorway:h-[77px]"
    >
      {#if media !== null}
        <div
          aria-hidden="true"
          class="pointer-events-none absolute inset-x-0 top-0 -z-[1] h-[calc(100%+2rem)] bg-gradient-to-b from-background/80 via-background/40 to-transparent @3xl/doorway:hidden"
        ></div>
      {/if}

      <StatusStrip
        meta={chipMeta}
        joinedAtMs={null}
        showTitle={media !== null}
        titleClass={roomShown ? "@3xl/doorway:hidden" : undefined}
        leading={brand ? brandItem : undefined}
        trailing={presence}
      />
    </header>

    <div
      class="col-start-1 row-start-2 min-h-0 @3xl/doorway:relative @3xl/doorway:flex @3xl/doorway:items-center @3xl/doorway:px-[6%] @3xl/doorway:pb-2"
    >
      <RoomBackdrop
        {people}
        emoji={meta.circleEmoji}
        title={roomTitle}
        subtitle={callTitle === null ? null : meta.conversationTitle}
        beside={media !== null}
      />

      {#if media !== null}
        <div
          class="absolute inset-0 -z-10 @3xl/doorway:relative @3xl/doorway:inset-auto @3xl/doorway:z-auto @3xl/doorway:flex @3xl/doorway:max-h-[calc(100%-3rem)] @3xl/doorway:w-[min(56%,52rem)]"
        >
          <PreviewTile
            stream={cameraOn ? media.stream : null}
            class="size-full bg-muted/40 @3xl/doorway:aspect-video @3xl/doorway:h-auto @3xl/doorway:max-h-full @3xl/doorway:min-h-0 @3xl/doorway:rounded-xl @3xl/doorway:border @3xl/doorway:border-border/70 @3xl/doorway:bg-muted @3xl/doorway:shadow-lg"
          />

          {#if hint !== null}
            <p
              class="absolute inset-x-0 top-full mt-2 hidden px-1 text-[13px] text-muted-foreground @3xl/doorway:block"
            >
              {hint}
            </p>
          {/if}
        </div>
      {/if}
    </div>

    {#if overlay}
      <div
        class="pointer-events-none z-10 col-start-1 row-start-2 flex max-h-full min-h-0 flex-col items-center justify-end gap-2 self-end px-3 pt-3 [&>*]:pointer-events-auto"
      >
        {@render overlay()}
      </div>
    {/if}

    <svelte:element
      this={onsubmit ? "form" : "div"}
      class="col-start-1 row-start-3 flex flex-col items-center gap-3 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      {onsubmit}
      novalidate={onsubmit ? true : undefined}
    >
      {#if hint !== null}
        <p
          class="max-w-md text-balance rounded-xl bg-background/60 px-3 py-1 text-center text-[13px] text-muted-foreground backdrop-blur-md @3xl/doorway:hidden"
        >
          {hint}
        </p>
      {/if}

      {@render fields?.()}

      {#if media !== null && (action || lead)}
        <DoorwayBar {media} {onMediaChange} {action} {lead} />
      {:else if action}
        {@render action()}
      {/if}

      {@render aside?.()}
    </svelte:element>
  </div>
</Tooltip.Provider>

<style>
  .doorway-face-cut {
    mask-image: radial-gradient(circle at 25px 50%, transparent 11.75px, #000 12.25px);
  }
</style>
