<script lang="ts">
  import type { CallPerson } from "./types";
  import { FacehashAvatar } from "@reintersect/ui";
  import { buildAvatarSrcset } from "$lib/attachments/imageSources";
  import { wrapApollo } from "$lib/utils";
  import { presenceFaces } from "./callPeople";

  const WIDE_LIMIT = 3;

  const OVERFLOW_CHIP_CLASS =
    "relative -ml-2 size-[22px] shrink-0 items-center justify-center rounded-full bg-muted text-[10px] leading-none font-semibold tabular-nums text-muted-foreground";

  interface Props {
    people: readonly CallPerson[];
    label?: string;
  }

  const { people: present, label }: Props = $props();

  const people = $derived(presenceFaces(present));
  const visible = $derived(people.slice(0, WIDE_LIMIT));
  const wideOverflow = $derived(Math.max(0, people.length - WIDE_LIMIT));
  const narrowOverflow = $derived(Math.max(0, people.length - (WIDE_LIMIT - 1)));
</script>

<div class="flex min-w-0 items-center gap-2">
  {#if people.length > 0}
    <div class="-m-px flex shrink-0 items-center" aria-hidden="true">
      {#each visible as person, index (person.id)}
        <div
          class:call-presence-cut={index < people.length - 1}
          class:call-presence-third={index === WIDE_LIMIT - 1}
          class="relative size-6 shrink-0 p-px {index === 0 ? '' : '-ml-[9px]'}"
        >
          <FacehashAvatar
            id={person.memberId ?? person.id}
            name={person.name}
            imageUrl={wrapApollo(person.image)}
            srcset={buildAvatarSrcset(person)}
            sizes="22px"
            class="size-[22px]"
          />
        </div>
      {/each}
      {#if wideOverflow > 0}
        <div class="call-presence-wide flex {OVERFLOW_CHIP_CLASS}">+{wideOverflow}</div>
      {/if}
      {#if narrowOverflow > 0}
        <div class="call-presence-narrow hidden {OVERFLOW_CHIP_CLASS}">+{narrowOverflow}</div>
      {/if}
    </div>
  {/if}
  {#if label}
    <span class="truncate text-[13px] leading-5 text-muted-foreground">{label}</span>
  {/if}
  <span class="sr-only">{people.map(({ name }) => name).join(", ")}</span>
</div>

<style>
  .call-presence-cut {
    mask-image: radial-gradient(circle at 27px 50%, transparent 12.75px, #000 13.25px);
  }

  @container (max-width: 419px) {
    .call-presence-third,
    .call-presence-wide {
      display: none;
    }

    .call-presence-narrow {
      display: flex;
    }
  }
</style>
