<script lang="ts">
  import type { FeatureSectionId, FeatureSelection } from "./feature-types";
  import { onMount } from "svelte";
  import Icon from "$lib/components/Icon.svelte";
  import FeatureIllustration from "./FeatureIllustration.svelte";
  import { beginReplay, releaseReplay } from "./feature-replay";
  import { FEATURES } from "./features";
  import "./feature-bento.css";
  import "./decision-bento.css";
  import "./supporting-bento.css";
  import "./feature-rail.css";

  interface Props {
    section: FeatureSectionId;
    onSelect: (selection: FeatureSelection) => void;
    suspended?: boolean;
  }

  const { section, onSelect, suspended = false }: Props = $props();

  const AUTO_ADVANCE_MS = 6000;
  const features = $derived(FEATURES.filter((feature) => feature.section === section));
  let autoplayComplete = $state(false);
  let bentoElement = $state<HTMLDivElement>();
  let documentVisible = $state(true);
  let hasMounted = $state(false);
  let isFocused = $state(false);
  let isHovering = $state(false);
  let isInteracting = $state(false);
  let isRailLayout = $state(false);
  let isVisible = $state(false);
  let reducedMotion = $state(false);
  const pointer = { frame: 0, card: null as HTMLButtonElement | null, x: 0, y: 0 };

  const paintPointerPosition = () => {
    pointer.frame = 0;
    const { card } = pointer;
    if (!card) return;

    const bounds = card.getBoundingClientRect();
    card.style.setProperty("--pointer-x", `${pointer.x - bounds.left}px`);
    card.style.setProperty("--pointer-y", `${pointer.y - bounds.top}px`);
  };

  const updatePointerPosition = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;

    pointer.card = event.currentTarget as HTMLButtonElement;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!pointer.frame) pointer.frame = requestAnimationFrame(paintPointerPosition);
  };

  const resetPointerPosition = (event: PointerEvent) => {
    const card = event.currentTarget as HTMLButtonElement;

    if (pointer.card === card) {
      cancelAnimationFrame(pointer.frame);
      pointer.frame = 0;
      pointer.card = null;
    }
    card.style.removeProperty("--pointer-x");
    card.style.removeProperty("--pointer-y");
  };

  const leaveCard = (event: PointerEvent) => {
    resetPointerPosition(event);
    releaseReplay(event);
  };

  const beginInteraction = () => {
    isInteracting = true;
  };

  const endInteraction = () => {
    isInteracting = false;
  };

  const handlePointerEnter = (event: PointerEvent) => {
    if (event.pointerType !== "touch") isHovering = true;
  };

  const handlePointerLeave = (event: PointerEvent) => {
    if (event.pointerType !== "touch") isHovering = false;
  };

  const handleFocusIn = (event: FocusEvent) => {
    isFocused = event.target instanceof Element && event.target.matches(":focus-visible");
  };

  const handleFocusOut = (event: FocusEvent) => {
    const { relatedTarget } = event;
    if (relatedTarget instanceof Node && bentoElement?.parentElement?.contains(relatedTarget))
      return;

    isFocused = false;
  };

  const advanceCard = () => {
    const element = bentoElement;
    if (!element) return;

    if (element.scrollLeft >= element.scrollWidth - element.clientWidth - 8) {
      autoplayComplete = true;
      return;
    }

    const cards = Array.from(element.querySelectorAll<HTMLButtonElement>(".feature-card"));
    const inset = Number.parseFloat(getComputedStyle(element).scrollPaddingLeft);
    const currentIndex = cards.reduce(
      (index, card, cardIndex) =>
        card.offsetLeft - inset <= element.scrollLeft + 8 ? cardIndex : index,
      0,
    );
    const nextCard = cards[currentIndex + 1];

    if (!nextCard) {
      autoplayComplete = true;
      return;
    }

    element.scrollTo({
      left: nextCard.offsetLeft - inset,
      behavior: reducedMotion ? "auto" : "smooth",
    });
  };

  $effect(() => {
    if (
      !(hasMounted && isRailLayout && isVisible && documentVisible) ||
      reducedMotion ||
      suspended ||
      autoplayComplete ||
      isFocused ||
      isHovering ||
      isInteracting ||
      features.length < 2
    ) {
      return;
    }

    const interval = window.setInterval(advanceCard, AUTO_ADVANCE_MS);
    return () => window.clearInterval(interval);
  });

  onMount(() => {
    const element = bentoElement;
    if (!element) return;

    hasMounted = true;
    documentVisible = !document.hidden;
    const surface = element.closest<HTMLElement>(".homepage-surface");
    const updateSurfaceSize = () => {
      isRailLayout = (surface?.getBoundingClientRect().width ?? 0) <= 1100;
    };
    const surfaceObserver = surface ? new ResizeObserver(updateSurfaceSize) : undefined;
    const visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry?.isIntersecting === true && entry.intersectionRatio >= 0.25;
      },
      { threshold: [0, 0.25] },
    );
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateMotionPreference = () => {
      reducedMotion = motionQuery.matches;
    };
    const updateDocumentVisibility = () => {
      documentVisible = !document.hidden;
    };

    updateSurfaceSize();
    updateMotionPreference();
    if (surfaceObserver && surface) surfaceObserver.observe(surface);
    visibilityObserver.observe(element);
    motionQuery.addEventListener("change", updateMotionPreference);
    document.addEventListener("visibilitychange", updateDocumentVisibility);
    document.addEventListener("pointerup", endInteraction);
    document.addEventListener("pointercancel", endInteraction);

    return () => {
      cancelAnimationFrame(pointer.frame);
      hasMounted = false;
      surfaceObserver?.disconnect();
      visibilityObserver.disconnect();
      motionQuery.removeEventListener("change", updateMotionPreference);
      document.removeEventListener("visibilitychange", updateDocumentVisibility);
      document.removeEventListener("pointerup", endInteraction);
      document.removeEventListener("pointercancel", endInteraction);
    };
  });
</script>

<section
  class="feature-discovery"
  aria-label={`${section.charAt(0).toUpperCase()}${section.slice(1)} features`}
  onpointerdown={beginInteraction}
  onpointerenter={handlePointerEnter}
  onpointerleave={handlePointerLeave}
  onfocusin={handleFocusIn}
  onfocusout={handleFocusOut}
>
  <div
    bind:this={bentoElement}
    class="feature-bento"
    class:feature-bento-lead={section === "remember"}
    data-feature-section={section}
  >
    {#each features as feature (feature.id)}
      <button
        type="button"
        class="feature-card"
        data-feature-id={feature.id}
        aria-label={feature.title}
        aria-haspopup="dialog"
        onpointerenter={beginReplay}
        onpointermove={updatePointerPosition}
        onpointerleave={leaveCard}
        onclick={(event) => onSelect({ feature, source: event.currentTarget, keyboard: event.detail === 0 })}
      >
        <span class="feature-card-art" data-feature-art
          ><FeatureIllustration featureId={feature.id} /></span
        >
        <span class="feature-card-copy">
          <span class="feature-card-title">{feature.title}</span>
          <span class="feature-card-summary">{feature.summary}</span>
        </span>
        <span class="feature-card-expand" aria-hidden="true"
          ><Icon id="plus" size={16} strokeWidth={1.7} /></span
        >
      </button>
    {/each}
  </div>
</section>
