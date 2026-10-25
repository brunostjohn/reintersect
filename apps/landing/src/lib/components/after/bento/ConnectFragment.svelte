<script module lang="ts">
  import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash";
  import { CONNECT } from "./content";

  const GUEST_FILL = getColor(DEFAULT_COLORS, stringHash(CONNECT.guest.id));

  const initials = (name: string) =>
    name
      .split(/\s+/u)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word.charAt(0).toUpperCase())
      .join("");
</script>

<script lang="ts">
  import Avatar from "$lib/components/replica/base/Avatar.svelte";
  import PeerLogo from "$lib/components/replica/base/PeerLogo.svelte";
  import SlackGlyph from "$lib/components/replica/base/SlackGlyph.svelte";
  import { PEOPLE } from "$lib/story/fixtures";
  import FragmentRow from "./FragmentRow.svelte";
</script>

<div class="flex h-full flex-col">
  <div class="flex h-12 shrink-0 items-center gap-3 border-b border-border/70 bg-background px-3">
    <div class="flex min-h-8 min-w-0 flex-1 items-center gap-x-2">
      <span class="flex shrink-0 items-center justify-center">
        <PeerLogo logo={CONNECT.peerLogo} class="size-7" />
      </span>
      <p
        class="min-w-0 truncate text-[15px] font-semibold leading-7 tracking-[-0.02em] text-foreground"
      >
        {CONNECT.peer.name}
      </p>
      <div class="flex min-w-0 items-center gap-2.5">
        <span class="min-w-0 shrink-[999] truncate text-[13px] leading-5 text-muted-foreground">
          {CONNECT.circleName}
        </span>
        <span
          class="inline-flex h-6 max-w-full shrink-0 items-center gap-1.5 rounded-full border border-border px-2 text-xs text-muted-foreground"
          data-bento-pulse
        >
          <SlackGlyph class="size-3 shrink-0" />
          <span class="truncate">{CONNECT.connected}</span>
        </span>
      </div>
    </div>
  </div>

  <div class="flex flex-1 flex-col justify-end pb-3">
    <div data-bento-flash style:--i={0}>
      <FragmentRow name={CONNECT.guest.name} message={CONNECT.question}>
        {#snippet avatar()}
          <span
            class="relative isolate flex size-8 shrink-0 select-none overflow-hidden rounded-full ring-1 ring-[color:var(--avatar-ring)] [--avatar-ring:rgb(255_255_255/0.15)] [container-type:inline-size]"
          >
            <span
              class="flex size-full items-center justify-center rounded-[inherit] text-[length:40cqi] font-semibold leading-none text-black"
              style:background-color={GUEST_FILL}
            >
              {initials(CONNECT.guest.name)}
            </span>
          </span>
        {/snippet}
      </FragmentRow>
    </div>
    <div data-bento-flash style:--i={1}>
      <FragmentRow
        name={PEOPLE[CONNECT.answeredBy].name}
        message={CONNECT.answer}
        showTag={CONNECT.answer.conversation !== CONNECT.question.conversation}
      >
        {#snippet avatar()}
          <Avatar person={PEOPLE[CONNECT.answeredBy]} size={32} />
        {/snippet}
      </FragmentRow>
    </div>
  </div>
</div>
