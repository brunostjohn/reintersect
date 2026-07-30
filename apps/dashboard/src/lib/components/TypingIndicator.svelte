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
  import { cubicInOut, cubicOut } from "svelte/easing";
  import { prefersReducedMotion } from "svelte/motion";
  import { scale } from "svelte/transition";

  interface Props {
    members?: TypingIndicatorMember[];
    class?: string;
    containerClass?: string;
  }

  type AnimationItem =
    | {
        id: string;
        index: number;
        kind: "avatar";
        member: TypingIndicatorMember;
      }
    | {
        id: "typing-text";
        kind: "text";
      };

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
  const animationItems = $derived<AnimationItem[]>([
    ...avatarsToShow.map((member, index) => ({
      id: member.id,
      index,
      kind: "avatar" as const,
      member,
    })),
    { id: "typing-text", kind: "text" },
  ]);

  const itemEnter = (kind: AnimationItem["kind"]) => ({
    duration: kind === "avatar" && !prefersReducedMotion.current ? 160 : 0,
    easing: cubicOut,
    opacity: kind === "avatar" ? 0 : 1,
    start: kind === "avatar" ? 0.92 : 1,
  });

  const itemExit = (kind: AnimationItem["kind"]) => ({
    duration: kind === "avatar" && !prefersReducedMotion.current ? 120 : 0,
    easing: cubicOut,
    opacity: kind === "avatar" ? 0 : 1,
    start: kind === "avatar" ? 0.92 : 1,
  });

  const layoutMove = () => ({
    duration: prefersReducedMotion.current ? 0 : 180,
    easing: cubicInOut,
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
    <div class={cn("flex items-center text-xs text-muted-foreground", className)}>
      {#each animationItems as item (item.id)}
        <span
          class={cn(
            "typing-item",
            item.kind === "avatar" && "relative inline-flex",
            item.kind === "avatar" && item.index > 0 && "-ml-1.5",
            item.kind === "text" && "typing-shimmer ml-2",
          )}
          style:z-index={item.kind === "avatar" ? avatarsToShow.length - item.index : undefined}
          data-text={item.kind === "text" ? typingText : undefined}
          aria-hidden={item.kind === "avatar" ? "true" : undefined}
          aria-live={item.kind === "text" ? "polite" : undefined}
          aria-atomic={item.kind === "text" ? "true" : undefined}
          in:scale={itemEnter(item.kind)}
          out:scale={itemExit(item.kind)}
          animate:flip={layoutMove()}
        >
          {#if item.kind === "avatar"}
            <Avatar.Root class="size-6 overflow-hidden bg-transparent">
              <Avatar.Image
                src={item.member.image}
                alt={item.member.fullName}
                class="size-full object-cover"
              />
              <Avatar.Fallback class="bg-transparent text-[0.6rem]">
                <Facehash
                  id={item.member.id}
                  initials={item.member.initials}
                  intensity3d="medium"
                  size="100%"
                />
              </Avatar.Fallback>
            </Avatar.Root>
          {:else}
            {typingText}
          {/if}
        </span>
      {/each}
    </div>
  </div>
{/if}

<style>
  .typing-panel {
    will-change: transform, opacity;
  }

  .typing-item {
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
