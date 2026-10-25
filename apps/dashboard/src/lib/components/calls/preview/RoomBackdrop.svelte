<script lang="ts">
  import type { DoorwayPerson } from "./types";
  import { cn } from "@reintersect/ui/utils";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import TileAvatar from "$lib/components/calls/stage/TileAvatar.svelte";
  import { doorwayName } from "./doorwayCopy";

  interface Props {
    people: readonly DoorwayPerson[];
    emoji: string;
    title: string;
    subtitle: string | null;
    beside: boolean;
  }

  const { people, emoji, title, subtitle, beside }: Props = $props();

  const tiles = $derived(
    people.map((person) => ({ ...person, imageSrcset: buildAvatarSrcset(person) })),
  );
  const columns = $derived.by(() => {
    if (people.length <= 3) return 1;
    if (people.length <= 8) return 2;

    return 3;
  });
</script>

<div
  aria-hidden="true"
  data-join-room
  class={cn(
    "pointer-events-none absolute inset-0 -z-10 select-none @3xl/doorway:bottom-2",
    beside &&
      people.length > 0 &&
      "@3xl/doorway:left-[58%] @3xl/doorway:[mask-image:linear-gradient(to_right,transparent,black_14%)]",
    beside && people.length === 0 && "@3xl/doorway:left-[calc(6%_+_min(49.28%,52rem))]",
  )}
>
  {#if people.length > 0}
    <div
      class="grid size-full auto-rows-fr gap-3 px-3 pb-3 opacity-45 @3xl/doorway:pb-8 @3xl/doorway:pt-[19px]"
      style:grid-template-columns="repeat({columns}, minmax(0, 1fr))"
    >
      {#each tiles as person (person.identity)}
        <div
          class="@container relative flex min-h-0 items-center justify-center overflow-hidden rounded-xl border border-border/70 bg-muted/50"
          data-join-key={person.identity}
          data-join-tile
        >
          <TileAvatar participant={person} sizes="112px" class="size-14 @xs:size-20 @md:size-28" />

          <span
            class="absolute bottom-2 left-2 max-w-[calc(100%-1rem)] truncate rounded-full bg-background/70 px-2 py-0.5 text-[11px] font-medium text-foreground"
          >
            {doorwayName(person)}
          </span>
        </div>
      {/each}
    </div>
  {:else}
    <div class="flex size-full flex-col items-center justify-center gap-4 px-8 text-center">
      <span class="text-[88px] leading-none opacity-60 grayscale-[35%]">{emoji}</span>
      <p
        class="max-w-[18ch] text-balance text-3xl font-semibold leading-tight tracking-[-0.025em] text-muted-foreground/60 @3xl/doorway:text-4xl"
      >
        {title}
      </p>

      {#if subtitle !== null}
        <p class="max-w-[40ch] text-balance text-sm text-muted-foreground">{subtitle}</p>
      {/if}
    </div>
  {/if}
</div>
