<script lang="ts">
  import type { FeatureSelection } from "./feature-types";
  import { Dialog } from "@reintersect/ui";
  import Icon from "$lib/components/Icon.svelte";
  import FeatureIllustration from "./FeatureIllustration.svelte";
  import { captureFeatureOpened } from "./feature-analytics";
  import { createFeatureMotion } from "./feature-motion";
  import "./feature-panel.css";

  interface Props {
    selection: FeatureSelection;
    onClose: () => void;
  }

  const { selection, onClose }: Props = $props();

  let panel = $state<HTMLDivElement | null>(null);
  let closeButton = $state<HTMLButtonElement>();
  let open = $state(true);
  const runtime = {
    motion: undefined as ReturnType<typeof createFeatureMotion> | undefined,
    source: undefined as HTMLElement | undefined,
    closing: false,
  };

  const restoreFocus = () => {
    const source = runtime.source ?? selection.source;
    if (document.activeElement === source) return;

    source.focus({ preventScroll: true });
  };

  const close = async () => {
    if (runtime.closing) return;

    runtime.closing = true;
    await runtime.motion?.close();
    open = false;
    onClose();
  };

  $effect(() => {
    if (!panel) return;

    runtime.source = selection.source;
    const motion = createFeatureMotion({
      panel,
      source: selection.source,
      overlay: document.querySelector<HTMLElement>(".feature-panel-overlay"),
      keyboard: selection.keyboard,
      reducedMotion: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      isDrawer: () => window.matchMedia("(max-width: 767px)").matches,
    });
    runtime.motion = motion;
    void motion.open().then((confirmed) => {
      if (!confirmed) return;

      captureFeatureOpened({
        feature_id: selection.feature.id,
        section_id: selection.feature.section,
        surface: window.matchMedia("(max-width: 767px)").matches ? "drawer" : "dialog",
      });
    });
    return () => motion.destroy();
  });
</script>

<Dialog.Root {open} onOpenChange={(value) => { if (!value) void close(); }}>
  <Dialog.Content
    bind:ref={panel}
    class="feature-panel"
    hideClose
    overlayProps={{ class: "feature-panel-overlay" }}
    onOpenAutoFocus={(event) => { event.preventDefault(); closeButton?.focus({ preventScroll: true }); }}
    onCloseAutoFocus={(event) => { event.preventDefault(); restoreFocus(); }}
    onEscapeKeydown={(event) => { event.preventDefault(); void close(); }}
    onInteractOutside={(event) => { event.preventDefault(); void close(); }}
  >
    <div class="feature-panel-scroll">
      <Dialog.Title class="feature-panel-title">{selection.feature.title}</Dialog.Title>
      <Dialog.Description class="feature-panel-summary"
        >{selection.feature.summary}</Dialog.Description
      >
      <p class="feature-panel-explanation">{selection.feature.detail}</p>
      <div class="feature-panel-art">
        <FeatureIllustration featureId={selection.feature.id} expanded />
      </div>
    </div>
    <button
      bind:this={closeButton}
      type="button"
      class="feature-panel-close"
      aria-label="Close feature details"
      onclick={() => { void close(); }}
    >
      <Icon id="x" size={20} strokeWidth={1.7} />
    </button>
  </Dialog.Content>
</Dialog.Root>
