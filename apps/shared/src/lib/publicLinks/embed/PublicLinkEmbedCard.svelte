<script lang="ts">
  import type { PublicLinkPageState } from "$lib/publicLinks/types";
  import ArrowUpRight from "@lucide/svelte/icons/arrow-up-right";
  import ConnectPeerLogo from "@reintersect/connect-svelte/components/ConnectPeerLogo";
  import { m } from "@reintersect/copy/messages";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import ReintersectMark from "@reintersect/ui/components/ReintersectMark";
  import { provideServerFaces } from "@reintersect/ui/serverFaces";
  import { Option } from "effect";
  import {
    publicLinkEmbedPeople,
    publicLinkExcerpt,
    publicLinkFacts,
    publicLinkTitle,
  } from "$lib/publicLinks/summary";
  import PublicLinkEmbedState, {
    EMBED_CARD_FRAME,
    EMBED_CARD_HEIGHT,
    EMBED_CARD_MARK,
  } from "./PublicLinkEmbedState.svelte";

  interface Props {
    state: PublicLinkPageState;
    pagePath: string;
    backendUrl: string;
    loadedImages: ReadonlyArray<string>;
  }

  const { state, pagePath, backendUrl, loadedImages }: Props = $props();

  provideServerFaces();

  const shownImage = (url: string | null) =>
    url !== null && loadedImages.includes(url) ? new URL(url, backendUrl).href : null;
</script>

{#if state._tag === "Ready"}
  {@const { workspace, circle } = state.link}
  {@const title = publicLinkTitle(state.link)}
  {@const excerpt = Option.getOrNull(publicLinkExcerpt(state.link))}
  {@const facts = publicLinkFacts(state.link)}
  {@const people = publicLinkEmbedPeople(state.link)}
  <a
    href={pagePath}
    target="_blank"
    rel="noopener"
    aria-label={m.public_links_viewer_embed_open_label({ title })}
    class={[
      EMBED_CARD_FRAME,
      "transition-colors hover:bg-[color-mix(in_srgb,hsl(var(--muted))_40%,hsl(var(--card)))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
    ]}
    style:height={EMBED_CARD_HEIGHT}
    data-embed-card=""
  >
    <div class="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
      <span class="flex shrink-0">
        <ConnectPeerLogo
          id={workspace.seed}
          name={workspace.name}
          avatarUrl={shownImage(workspace.logoUrl)}
          class="size-4"
          fallbackClass="text-[7px]"
        />
      </span>
      <span class="min-w-0 max-w-[10rem] truncate">{workspace.name}</span>
      {#if circle}
        <span class="shrink-0 text-muted-foreground/60" aria-hidden="true">·</span>
        <span class="min-w-0 shrink-[100] truncate">
          {#if circle.emoji}
            <span aria-hidden="true">{circle.emoji}</span>
          {/if}
          {circle.name}
        </span>
      {/if}
      <ReintersectMark class={EMBED_CARD_MARK} />
    </div>

    <p
      class="mt-2.5 line-clamp-2 text-[17px] font-semibold leading-snug tracking-[-0.01em] text-foreground"
    >
      {title}
    </p>

    {#if excerpt}
      <p
        class="mt-1 line-clamp-1 text-[13px] leading-5 text-muted-foreground @[25rem]:line-clamp-2"
      >
        {excerpt}
      </p>
    {/if}

    <div
      class="mt-auto flex min-w-0 items-center gap-2 pt-3 text-xs leading-4 text-muted-foreground"
    >
      <span class="-my-px flex shrink-0 items-center" aria-hidden="true">
        {#each people as person, index (person.id)}
          <span
            class={[
              "flex size-[18px] shrink-0 p-px",
              index > 0 && "-ml-[7px]",
              index < people.length - 1 && "face-cut",
            ]}
          >
            <FacehashAvatar
              id={person.id}
              name={person.name}
              imageUrl={shownImage(person.avatarUrl)}
              sizes="16px"
              class="size-4"
            />
          </span>
        {/each}
      </span>
      <span class="min-w-0 truncate">
        {#each facts as fact, index (fact.text)}
          <span
            class={[index > 0 && "before:mx-1.5 before:text-muted-foreground/60 before:content-['·']"]}
          >
            {#if fact.accent}
              <span
                class="mr-1.5 inline-block size-1.5 rounded-full bg-muted-foreground align-middle"
                aria-hidden="true"
              ></span>{fact.text}
            {:else}
              {fact.text}
            {/if}
          </span>
        {/each}
      </span>
      <span class="ml-auto flex shrink-0 items-center gap-0.5 pl-1 font-medium text-foreground">
        {m.public_links_viewer_embed_open()}
        <ArrowUpRight class="size-3.5" aria-hidden="true" />
      </span>
    </div>
  </a>
{:else}
  <PublicLinkEmbedState state={state._tag} />
{/if}

<style>
  .face-cut {
    mask-image: radial-gradient(circle at 20px 50%, transparent 9.75px, #000 10.25px);
  }
</style>
