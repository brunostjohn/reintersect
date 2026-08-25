<script lang="ts">
  import { profileName } from "@reintersect/effect/clientUtils";
  import { Array, pipe } from "effect";
  import * as Avatar from "#lib/components/ui/avatar/index.js";
  import { cn } from "#lib/utils.js";

  interface TypingMember {
    id: string;
    firstName?: string | null;
    lastName?: string | null;
    image?: string | null;
  }

  let {
    members = $bindable<TypingMember[]>([]),
    class: className,
    ...restProps
  }: {
    members?: TypingMember[];
    class?: string;
  } = $props();

  const memberCount = $derived(members.length);
  const isPlural = $derived(memberCount > 1);
  const displayText = $derived(isPlural ? "are typing" : "is typing");
  const maxAvatarsToShow = 3;
  const avatarsToShow = $derived(
    pipe(
      members,
      Array.filter(({ firstName, lastName }) => !!firstName && !!lastName),
      Array.take(maxAvatarsToShow),
    ),
  );
  const remainingCount = $derived(memberCount - maxAvatarsToShow);
</script>

{#if memberCount > 0}
  <div
    class={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}
    {...restProps}
  >
    <div class="flex -space-x-2">
      {#each avatarsToShow as member (member.id)}
        <Avatar.Root class="h-6 w-6 border-2 border-background">
          <Avatar.Image src={member.image} alt={profileName(member)} />
          <Avatar.Fallback class="text-xs">
            {member.firstName!.charAt(0).toUpperCase()}{member.lastName!.charAt(0).toUpperCase()}
          </Avatar.Fallback>
        </Avatar.Root>
      {/each}
    </div>

    <span>
      {#if remainingCount > 0}
        {avatarsToShow.map((member) => profileName(member)).join(", ")}
        {#if remainingCount === 1}
          and 1 other
        {:else}
          and {remainingCount} others
        {/if}
      {:else}
        {avatarsToShow.map((member) => profileName(member)).join(", ")}
      {/if}
      {displayText}
    </span>
  </div>
{/if}
