<script lang="ts">
  import type { ReactionActor } from "$lib/components/reactions/reactionActors";
  import { m } from "@reintersect/copy/messages";
  import { profileName } from "@reintersect/effect/clientUtils";
  import { useIsPhone } from "@reintersect/ui";
  import ReactionActorAvatar from "$lib/components/reactions/ReactionActorAvatar.svelte";
  import { useTextReactionResolution } from "$lib/components/reactions/textReactionResolution";
  import { testIdProps } from "$lib/utils";

  interface Props {
    actors: readonly ReactionActor[];
    emoji: string;
    label?: string;
    tooltipTestId?: string;
  }

  const { actors, emoji, label, tooltipTestId }: Props = $props();

  const isPhone = useIsPhone();
  const textReactionResolution = useTextReactionResolution();

  const textReactionNote = ({ anchorKeys, hasWholeReaction }: ReactionActor) => {
    if (hasWholeReaction || anchorKeys.length === 0) return;

    const isOrphaned = anchorKeys.every((key) => textReactionResolution.orphanedKeys.has(key));
    return isOrphaned
      ? m.composer_reaction_note_changed_text()
      : m.composer_reaction_note_highlighted_text();
  };
</script>

<div class="flex flex-col gap-1" {...(tooltipTestId ? testIdProps(tooltipTestId) : {})}>
  {#if label}
    <p class="font-mono text-xs text-muted-foreground">{label}</p>
  {/if}
  {#if emoji === "🦎"}
    <div class="flex items-center gap-2.5">
      🦎
      <p class="text-sm">{m.composer_reaction_lizard()}</p>
    </div>
  {/if}
  {#each actors as actor (actor.userId ?? actor.memberId ?? actor.id)}
    {@const note = textReactionNote(actor)}
    <div class={isPhone.current ? "flex min-h-12 items-center gap-3" : "flex items-center gap-2"}>
      <ReactionActorAvatar
        sizes={isPhone.current ? "36px" : "16px"}
        actorId={actor.actorId}
        memberId={actor.memberId}
        user={actor.user ?? null}
        external={actor.external}
        class={isPhone.current ? "size-9" : "size-4"}
      />
      <p class={isPhone.current ? "text-base" : "text-sm"}>
        {profileName(actor)}
        {#if actor.external?.subtitle}
          <span class="text-muted-foreground">· {actor.external.subtitle}</span>
        {/if}
        {#if note}
          <span class="text-muted-foreground">{note}</span>
        {/if}
      </p>
    </div>
  {/each}
</div>
