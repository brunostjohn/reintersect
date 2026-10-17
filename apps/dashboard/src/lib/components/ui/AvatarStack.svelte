<script lang="ts">
  import type { ReactionActorUser } from "$lib/components/reactions/reactionActors";
  import type { ExternalIdentity } from "$lib/identity/actorIdentity";
  import { cn } from "@reintersect/ui/utils";
  import ReactionActorAvatar from "$lib/components/reactions/ReactionActorAvatar.svelte";

  interface AvatarStackEntry {
    id: string;
    actorId?: string;
    memberId?: string;
    user?: ReactionActorUser | null;
    external?: ExternalIdentity;
  }

  interface Props {
    entries: readonly AvatarStackEntry[];
    max?: number;
    size?: "xs" | "sm";
    label: string;
    class?: string;
  }

  const { entries, max = 3, size = "xs", label, class: className }: Props = $props();

  const AVATAR_SIZES = { xs: "16px", sm: "20px" } as const;

  const visible = $derived(entries.slice(0, max));
  const overflow = $derived(entries.length - visible.length);
</script>

<span role="img" aria-label={label} class={cn("flex shrink-0 items-center", className)}>
  {#each visible as entry (entry.id)}
    <span
      class={cn(
        "relative flex shrink-0 rounded-full bg-background ring-2 ring-background first:ml-0",
        size === "xs" ? "-ml-1" : "-ml-1.5",
      )}
    >
      <ReactionActorAvatar
        sizes={AVATAR_SIZES[size]}
        actorId={entry.actorId}
        memberId={entry.memberId}
        user={entry.user}
        external={entry.external}
        class={size === "xs" ? "size-4" : "size-5"}
      />
    </span>
  {/each}
  {#if overflow > 0}
    <span
      aria-hidden="true"
      class={cn(
        "relative flex shrink-0 items-center justify-center rounded-full bg-muted font-medium tabular-nums text-muted-foreground ring-2 ring-background",
        size === "xs" ? "-ml-1 h-4 min-w-4 px-1 text-[9px]" : "-ml-1.5 h-5 min-w-5 px-1 text-[10px]",
      )}
    >
      +{overflow}
    </span>
  {/if}
</span>
