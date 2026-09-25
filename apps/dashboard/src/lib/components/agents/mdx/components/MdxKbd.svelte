<script lang="ts">
  // i18n-ignore-file: keyboard key glyph table rendered as keycaps
  import { stringAttr } from "$lib/components/agents/mdx/attrs";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const isMac = typeof navigator !== "undefined" && navigator.userAgent.includes("Mac");

  const GLYPHS: Record<string, string> = {
    mod: isMac ? "⌘" : "Ctrl",
    cmd: "⌘",
    meta: "⌘",
    ctrl: isMac ? "⌃" : "Ctrl",
    control: isMac ? "⌃" : "Ctrl",
    shift: "⇧",
    alt: isMac ? "⌥" : "Alt",
    opt: "⌥",
    option: "⌥",
    enter: "↵",
    return: "↵",
    esc: "Esc",
    escape: "Esc",
    tab: "⇥",
    space: "Space",
    backspace: "⌫",
    delete: "⌦",
    up: "↑",
    down: "↓",
    left: "←",
    right: "→",
  };

  const glyphFor = (piece: string) =>
    GLYPHS[piece.toLowerCase()] ?? (piece.length === 1 ? piece.toUpperCase() : piece);

  const pieces = $derived(
    (stringAttr(attributes.keys) ?? "")
      .split("+")
      .map((piece) => piece.trim())
      .filter((piece) => piece.length > 0)
      .map(glyphFor),
  );
</script>

{#if pieces.length > 0}
  <kbd
    class="border-border bg-muted text-muted-foreground inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 align-middle font-sans text-xs"
  >
    {pieces.join(" ")}
  </kbd>
{/if}
