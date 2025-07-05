<script lang="ts">
  import * as Avatar from "$lib/components/ui/avatar/index.js";
  import { cn } from "$lib/utils.js";

  interface TypingMember {
    id: string;
    firstName: string;
    lastName: string;
    image?: string;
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
  const avatarsToShow = $derived(members.slice(0, maxAvatarsToShow));
  const remainingCount = $derived(memberCount - maxAvatarsToShow);
</script>

{#if memberCount > 0}
  <div
    class={cn("text-muted-foreground flex items-center gap-2 text-xs", className)}
    {...restProps}
  >
    <div class="flex -space-x-2">
      {#each avatarsToShow as member}
        <Avatar.Root class="border-background h-6 w-6 border-2">
          <Avatar.Image src={member.image} alt={`${member.firstName} ${member.lastName}`} />
          <Avatar.Fallback class="text-xs">
            {member.firstName.charAt(0).toUpperCase()}{member.lastName.charAt(0).toUpperCase()}
          </Avatar.Fallback>
        </Avatar.Root>
      {/each}
    </div>

    <span>
      {#if remainingCount > 0}
        {avatarsToShow.map((m: TypingMember) => `${m.firstName} ${m.lastName}`).join(", ")}
        {#if remainingCount === 1}
          and 1 other
        {:else}
          and {remainingCount} others
        {/if}
      {:else}
        {avatarsToShow.map((m: TypingMember) => `${m.firstName} ${m.lastName}`).join(", ")}
      {/if}
      {displayText}
    </span>
  </div>
{/if}
