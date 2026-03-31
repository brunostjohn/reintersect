<script lang="ts" module>
  const lowlight = createLowlight(all);
</script>

<script lang="ts">
  import Check from "@lucide/svelte/icons/check";
  import ClipboardCopy from "@lucide/svelte/icons/clipboard-copy";
  import Loader2 from "@lucide/svelte/icons/loader-2";
  import { captureException } from "@sentry/sveltekit";
  import { match } from "arktype";
  import { DEV } from "esm-env";
  import { toHtml } from "hast-util-to-html";
  import { all, createLowlight } from "lowlight";
  import { Button, cn, mergeProps, Tooltip } from "$lib/components/ui";
  import { useAsyncAction } from "$lib/hooks";

  interface Props {
    language?: string | null;
    content?: string;
    languageClassPrefix?: string;
  }

  const { language = null, content = "", languageClassPrefix = "language-" }: Props = $props();

  let isHovering = $state(false);

  const copyAction = useAsyncAction({
    action: async () => {
      if (!content) return;
      try {
        await navigator.clipboard.writeText(content);
      } catch (error) {
        if (DEV) {
          console.error("Failed to copy code:", error);
        }
        captureException(error);
      }
    },
    visible: () => isHovering,
    toastMessage: "Copied to clipboard",
  });

  const toolTipMessages: Record<typeof copyAction.status, string> = {
    running: "Copying...",
    completed: "Copied!",
    idle: "Copy code",
  };

  const tooltipContent = $derived(toolTipMessages[copyAction.status]);

  const isLanguageRegistered = (lang: string) => {
    const languages = lowlight.listLanguages();
    return languages.includes(lang) || lowlight.registered?.(lang);
  };

  const highlightedHTML = $derived.by(() => {
    if (!content) {
      return "";
    }

    try {
      let result =
        language && isLanguageRegistered(language)
          ? lowlight.highlight(language, content)
          : lowlight.highlightAuto(content);

      return toHtml(result.children);
    } catch (error) {
      // Fallback to plain text if highlighting fails
      return escapeHtml(content);
    }
  });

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

  const codeClass = $derived(() => {
    if (!(language && languageClassPrefix)) {
      return null;
    }
    return `${languageClassPrefix}${language}`;
  });
</script>

<!-- // This is load bearing formatting. Do not change it or you will break the layout. -->
<pre
  class="group/node-codeblock relative"
  onmouseenter={() => (isHovering = true)}
  onmouseleave={() => (isHovering = false)}
><div
    class={cn(
      "absolute right-3 top-3 flex flex-row rounded px-0.5 opacity-0 group-hover/node-codeblock:opacity-100",
      "border-[0.5px] border-opacity-10 bg-background bg-opacity-75 backdrop-blur-xl backdrop-saturate-150"
    )}>
    <Tooltip.Root>
      <Tooltip.Trigger>
        {#snippet child({ props: tooltipProps })}
          <Button
            {...mergeProps(tooltipProps, {
              onclick: copyAction.run,
            })}
            variant="ghost"
            disabled={copyAction.status === "running"}
            class={cn(
              "h-7 w-7 rounded-none p-0 text-muted-foreground hover:text-foreground",
              "bg-transparent hover:bg-transparent"
            )}>
            {#if copyAction.status === "running"}
              <Loader2 class="size-4 animate-spin" />
            {:else if copyAction.status === "completed"}
              <Check class="size-4 text-green-500" />
            {:else}
              <ClipboardCopy class="size-4" />
            {/if}
          </Button>
        {/snippet}
      </Tooltip.Trigger>
      <Tooltip.Content>{tooltipContent}</Tooltip.Content>
    </Tooltip.Root>
  </div><code class={codeClass()}>{@html highlightedHTML}</code>
</pre>
