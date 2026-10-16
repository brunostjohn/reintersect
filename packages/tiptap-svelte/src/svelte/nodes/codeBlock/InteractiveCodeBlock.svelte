<script lang="ts">
  import type { Snippet } from "svelte";
  import type { CodeBlockFileLabel } from "./types.ts";
  import { isLanguageRegistered, lowlight } from "@reintersect/tiptap/isomorphic/codeBlock";
  import { toHtml } from "hast-util-to-html";
  import CodeBlockShell from "./CodeBlockShell.svelte";

  interface Props {
    language?: string | null;
    content?: string;
    languageClassPrefix?: string;
    streaming?: boolean;
    expanded?: boolean;
    onExpandedChange?: (expanded: boolean) => void;
    file?: CodeBlockFileLabel;
    actions?: Snippet;
  }

  const {
    language = null,
    content = "",
    languageClassPrefix = "language-",
    streaming = false,
    expanded,
    onExpandedChange,
    file,
    actions,
  }: Props = $props();

  const escapeHtml = (text: string) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return text.replace(/[&<>"']/g, (m) => map[m]);
  };

  const grammar = $derived(language && isLanguageRegistered(language) ? language : null);

  const highlight = (source: string, name: string | null) => {
    try {
      const result = name ? lowlight.highlight(name, source) : lowlight.highlightAuto(source);

      return result.children.length === 0 ? escapeHtml(source) : toHtml(result.children);
    } catch {
      return escapeHtml(source);
    }
  };

  const highlightedHTML = $derived(content ? highlight(content, grammar) : "");

  let highlightedLines = $state.raw({ source: "", html: "" });

  const completedLines = $derived(
    streaming && grammar ? content.slice(0, content.lastIndexOf("\n") + 1) : "",
  );
  const streamedCode = $derived(
    content.startsWith(highlightedLines.source)
      ? { html: highlightedLines.html, pending: content.slice(highlightedLines.source.length) }
      : { html: "", pending: content },
  );

  $effect(() => {
    const source = completedLines;
    const name = grammar;

    if (name === null || source === "" || source === highlightedLines.source) return;

    const frame = requestAnimationFrame(() => {
      highlightedLines = { source, html: highlight(source, name) };
    });

    return () => cancelAnimationFrame(frame);
  });

  const codeClass = $derived.by(() => {
    if (!(language && languageClassPrefix)) {
      return null;
    }
    return `${languageClassPrefix}${language}`;
  });

  const lineCount = $derived(content ? content.split("\n").length : 0);
</script>

<CodeBlockShell
  {language}
  {lineCount}
  copyText={() => content}
  {expanded}
  {onExpandedChange}
  {file}
  {actions}
>
  <!-- This formatting is load-bearing for codeblock layout. -->
  {#if streaming}
    <pre><code class={codeClass}>{@html streamedCode.html}{streamedCode.pending}</code></pre>
  {:else}
    <pre><code class={codeClass}>{@html highlightedHTML}</code></pre>
  {/if}
</CodeBlockShell>
