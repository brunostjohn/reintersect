<script module lang="ts">
  const MONTH = new Intl.DateTimeFormat("en-GB", { month: "long" });

  const MONTH_YEAR = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });
</script>

<script lang="ts">
  import type { FilesGroup } from "./filesGroups";
  import { m } from "@reintersect/copy/messages";
  import { useChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import MachineText from "$lib/components/circleChat/primitives/MachineText.svelte";
  import ActorAvatar from "$lib/components/identity/ActorAvatar.svelte";

  interface Props {
    group: FilesGroup;
    now: number;
    pinned?: boolean;
    hrefFor: (postId: string) => string;
  }

  const { group, now, pinned = false, hrefFor }: Props = $props();

  const interaction = useChatInteraction();

  const heading = $derived(group.heading);
  const placePostId = $derived(
    heading.kind === "place" && heading.place !== null ? heading.place.postId : undefined,
  );
  const monthLabel = (at: number) =>
    new Date(at).getFullYear() === new Date(now).getFullYear()
      ? MONTH.format(at)
      : MONTH_YEAR.format(at);
</script>

<h3
  class="-mx-1 flex min-h-9 items-center gap-2 bg-background px-1 py-1.5 text-xs font-medium leading-4 text-muted-foreground"
  data-files-heading={group.key}
>
  {#if heading.kind === "day"}
    <span>{m.circle_chat_views_files_day({ day: heading.day })}</span>
  {:else if heading.kind === "month"}
    <span>{monthLabel(heading.at)}</span>
  {:else if heading.kind === "person"}
    <ActorAvatar
      identity={heading.person.identity}
      sizes="16px"
      class="size-4 shrink-0 rounded-full"
    />
    <span class="min-w-0 text-foreground/80">{heading.person.name}</span>
  {:else if heading.place === null}
    <span>{m.circle_chat_views_files_in_chat()}</span>
  {:else}
    <a
      href={hrefFor(heading.place.postId)}
      tabindex={pinned ? -1 : undefined}
      data-sveltekit-noscroll
      data-sveltekit-preload-data="off"
      data-sveltekit-keepfocus
      {@attach placePostId === undefined ? undefined : interaction.paneIntent?.attach({ postId: placePostId })}
      class="min-w-0 rounded-sm text-foreground/80 underline-offset-2 [overflow-wrap:anywhere] transition-colors hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      {#if heading.place.title === null}
        {m.circle_chat_stream_action_open_conversation()}
      {:else if heading.place.titleSource === "machine"}
        <MachineText wrap>{heading.place.title}</MachineText>
      {:else}
        {heading.place.title}
      {/if}
    </a>
  {/if}
</h3>
