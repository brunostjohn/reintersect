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
    file?: CodeBlockFileLabel;
    actions?: Snippet;
  }

  const {
    language = null,
    content = "",
    languageClassPrefix = "language-",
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

  const highlightedHTML = $derived.by(() => {
    if (!content) {
      return "";
    }

    try {
      const result =
        language && isLanguageRegistered(language)
          ? lowlight.highlight(language, content)
          : lowlight.highlightAuto(content);

      return toHtml(result.children);
    } catch {
      return escapeHtml(content);
    }
  });

  const codeClass = $derived.by(() => {
    if (!(language && languageClassPrefix)) {
      return null;
    }
    return `${languageClassPrefix}${language}`;
  });

  const lineCount = $derived(content ? content.split("\n").length : 0);
</script>

<CodeBlockShell {language} {lineCount} copyText={() => content} {file} {actions}>
  <!-- This formatting is load-bearing for codeblock layout. -->
  <pre><code class={codeClass}>{@html highlightedHTML}</code></pre>
</CodeBlockShell>
