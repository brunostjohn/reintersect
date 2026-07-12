<script module lang="ts">
  export interface TypingIndicatorMember {
    firstName: string;
    fullName: string;
    id: string;
    image: string | undefined;
    initials: string;
    lastName: string;
  }
</script>

<script lang="ts">
  import { Facehash } from "@reintersect/facehash";
  import { Avatar, cn } from "@reintersect/ui";
  import { flip } from "svelte/animate";
  import { cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { fly } from "svelte/transition";

  interface Props {
    members?: TypingIndicatorMember[];
    class?: string;
    containerClass?: string;
  }

  const { members = [], class: className, containerClass }: Props = $props();

  const maxAvatarsToShow = 3;
  const avatarsToShow = $derived(members.slice(0, maxAvatarsToShow));
  const namedMembers = $derived(
    members.filter(({ firstName, lastName }) => !!firstName && !!lastName),
  );
  const memberCount = $derived(members.length);
  const isPlural = $derived(memberCount > 1);
  const displayText = $derived(isPlural ? "are typing" : "is typing");
  const shownNames = $derived(
    namedMembers
      .slice(0, maxAvatarsToShow)
      .map(({ firstName, lastName }) => `${firstName} ${lastName}`),
  );
  const remainingCount = $derived(Math.max(0, memberCount - shownNames.length));
  const subjectText = $derived.by(() => {
    if (shownNames.length === 0) return isPlural ? `${memberCount} people` : "Someone";

    const names = shownNames.join(", ");

    if (remainingCount === 1) return `${names} and 1 other`;
    if (remainingCount > 1) return `${names} and ${remainingCount} others`;

    return names;
  });
  const typingText = $derived(`${subjectText} ${displayText}...`);

  const avatarEnter = () => ({
    x: prefersReducedMotion.current ? 0 : -8,
    y: prefersReducedMotion.current ? 0 : 4,
    duration: prefersReducedMotion.current ? 0 : 140,
    easing: cubicOut,
    opacity: 0,
  });

  const avatarExit = () => ({
    x: prefersReducedMotion.current ? 0 : -8,
    y: prefersReducedMotion.current ? 0 : -2,
    duration: prefersReducedMotion.current ? 0 : 110,
    easing: cubicOut,
    opacity: 0,
  });

  const textChange = () => ({
    y: prefersReducedMotion.current ? 0 : 4,
    duration: prefersReducedMotion.current ? 0 : 120,
    easing: cubicOut,
    opacity: 0,
  });

  const avatarFlip = () => ({
    duration: prefersReducedMotion.current ? 0 : 140,
    easing: cubicOut,
  });

  const panelReveal = (node: Element) => {
    const { marginBottom, marginTop } = getComputedStyle(node);
    const { height } = node.getBoundingClientRect();
    const marginTopPixels = Number.parseFloat(marginTop);
    const marginBottomPixels = Number.parseFloat(marginBottom);

    // biome-ignore-start format: Preserve CSS template indentation; Biome churn is rejected by reviewdog.
    return {
      duration: prefersReducedMotion.current ? 0 : 180,
      easing: cubicOut,
      css: (t: number, u: number) => `
                              height: ${t * height}px;
                              margin-top: ${t * marginTopPixels}px;
                              margin-bottom: ${t * marginBottomPixels}px;
                              opacity: ${t};
                              overflow: hidden;
                              transform: translate3d(0, ${u * 6}px, 0);
                            `,
    };
    // biome-ignore-end format: Preserve CSS template indentation; Biome churn is rejected by reviewdog.
  };
</script>

{#if memberCount > 0}
  <div class={cn("typing-panel", containerClass)} transition:panelReveal>
    <div class={cn("flex items-center gap-2 text-xs text-muted-foreground", className)}>
      <div class="flex -space-x-1.5" aria-hidden="true">
        {#each avatarsToShow as member, index (member.id)}
          <span
            class="relative inline-flex"
            style:z-index={avatarsToShow.length - index}
            in:fly={avatarEnter()}
            out:fly={avatarExit()}
            animate:flip={avatarFlip()}
          >
            <Avatar.Root class="size-6 overflow-hidden bg-transparent">
              <Avatar.Image
                src={member.image}
                alt={member.fullName}
                class="size-full object-cover"
              />
              <Avatar.Fallback class="bg-transparent text-[0.6rem]">
                <Facehash
                  id={member.id}
                  initials={member.initials}
                  intensity3d="medium"
                  size="100%"
                />
              </Avatar.Fallback>
            </Avatar.Root>
          </span>
        {/each}
      </div>

      {#key typingText}
        <span
          class="typing-shimmer"
          data-text={typingText}
          aria-live="polite"
          aria-atomic="true"
          in:fly={textChange()}
          out:fly={textChange()}
        >
          {typingText}
        </span>
      {/key}
    </div>
  </div>
{/if}

<style>
  .typing-panel {
    will-change: transform, opacity;
  }

  .typing-shimmer {
    position: relative;
    display: inline-block;
    color: hsl(var(--muted-foreground));
  }

  .typing-shimmer::before {
    position: absolute;
    inset: 0;
    color: transparent;
    pointer-events: none;
    content: attr(data-text);
    background-image: linear-gradient(
      90deg,
      transparent 0%,
      transparent 40%,
      hsl(var(--foreground)) 50%,
      transparent 60%,
      transparent 100%
    );
    background-repeat: no-repeat;
    background-size: 400% 100%;
    background-clip: text;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    animation: typing-shimmer 2000ms linear infinite;
  }

  @keyframes typing-shimmer {
    0% {
      background-position: 100% 0;
    }

    100% {
      background-position: 0% 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .typing-shimmer::before {
      animation: none;
    }
  }
</style>
