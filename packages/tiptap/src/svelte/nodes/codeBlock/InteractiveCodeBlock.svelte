<script lang="ts" module>
  const lowlight = createLowlight(all);
</script>

<script lang="ts">
  import ClipboardCopy from "@lucide/svelte/icons/clipboard-copy";
  import { AsyncActionButton, cn, IsPhone, useActionFeedback } from "@reintersect/ui";
  import { captureException } from "@sentry/svelte";
  import { toHtml } from "hast-util-to-html";
  import { all, createLowlight } from "lowlight";

  interface Props {
    language?: string | null;
    content?: string;
    languageClassPrefix?: string;
  }

  const { language = null, content = "", languageClassPrefix = "language-" }: Props = $props();

  let isHovering = $state(false);
  const isPhone = new IsPhone();

  const copyFeedback = useActionFeedback(() => ({
    visible: isHovering || isPhone.current,
    showFailedState: true,
    tooltips: {
      running: "Copying...",
      completed: "Copied!",
      idle: "Copy code",
      failed: "Copy failed. Try again.",
      toast: "Copied to clipboard",
    },
  }));

  const copyCode = async () => {
    if (!content) return;

    try {
      await navigator.clipboard.writeText(content);
    } catch (error) {
      captureException(error);
      throw error;
    }
  };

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

  const isLanguageRegistered = (lang: string) => {
    const languages = lowlight.listLanguages();
    return languages.includes(lang) || lowlight.registered?.(lang);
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
</script>

<!-- This formatting is load-bearing for codeblock layout. -->
<pre
  class="group/node-codeblock relative"
  onmouseenter={() => (isHovering = true)}
  onmouseleave={() => (isHovering = false)}
><div
    class={cn(
      "absolute right-3 top-3 flex flex-row rounded px-0.5 opacity-100 md:opacity-0 md:group-hover/node-codeblock:opacity-100",
      "border-[0.5px] border-opacity-10 bg-background bg-opacity-75 backdrop-blur-xl backdrop-saturate-150"
    )}>
    <AsyncActionButton feedback={copyFeedback} run={copyCode}>
      <ClipboardCopy class="size-4" />
    </AsyncActionButton>
  </div><code class={codeClass}>{@html highlightedHTML}</code>
</pre>
