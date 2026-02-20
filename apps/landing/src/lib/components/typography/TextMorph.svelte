<script lang="ts">
  import { useDerivedWithDtor } from "@reintersect/ui";
  import { TextMorph as Morph } from "torph";

  interface Props {
    text: string;
    locale?: Intl.LocalesArgument;
    duration?: number;
    ease?: string;
    debug?: boolean;
    disabled?: boolean;
    respectReducedMotion?: boolean;
    onAnimationStart?: (() => void) | undefined;
    onAnimationComplete?: (() => void) | undefined;
    class?: string;
    style?: string;
    as?: string;
  }

  const {
    text,
    locale = "en",
    duration = 400,
    ease = "cubic-bezier(0.19, 1, 0.22, 1)",
    debug = false,
    disabled = false,
    respectReducedMotion = true,
    onAnimationStart,
    onAnimationComplete,
    class: className,
    style,
    as = "div",
  }: Props = $props();

  let containerRef = $state<HTMLDivElement | null>(null);

  const morphInstance = useDerivedWithDtor({
    get: () =>
      containerRef
        ? new Morph({
            element: containerRef,
            locale,
            duration,
            ease,
            debug,
            disabled,
            respectReducedMotion,
            onAnimationStart,
            onAnimationComplete,
          })
        : null,
    cleanup: (morphInstance) => {
      morphInstance?.destroy();
    },
  });

  $effect(() => {
    if (morphInstance.current) {
      morphInstance.current.update(text);
    }
  });
</script>

<svelte:element this={as} bind:this={containerRef} class={className} {style}> </svelte:element>
