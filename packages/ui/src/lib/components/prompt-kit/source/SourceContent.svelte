<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { cn } from "#lib/utils.js";
  import { Content as HoverCardContent } from "#lib/components/ui/hover-card/index.js";
  import { getSourceContext } from "#lib/components/prompt-kit/source/source-context.svelte.js";

  interface Props {
    title: string;
    description: string;
    class?: string;
    [key: string]: any;
  }

  let { title, description, class: className, ...restProps }: Props = $props();

  const sourceContext = getSourceContext();

  let displayDomain = $derived(sourceContext.domain.replace("www.", ""));
  let faviconUrl = $derived(
    `https://www.google.com/s2/favicons?sz=64&domain_url=${encodeURIComponent(sourceContext.href)}`,
  );
</script>

<HoverCardContent class={cn("w-80 p-0 shadow-sm", className)} {...restProps}>
  <a
    href={sourceContext.href}
    target="_blank"
    rel="noopener noreferrer"
    class="flex flex-col gap-2 p-3"
  >
    <div class="flex items-center gap-1.5">
      <img
        src={faviconUrl}
        alt={m.ui_source_favicon_alt()}
        class="size-4 rounded-full"
        width="16"
        height="16"
      >
      <div class="text-primary truncate text-sm">
        {displayDomain}
      </div>
    </div>
    <div class="line-clamp-2 text-sm font-medium">{title}</div>
    <div class="text-muted-foreground line-clamp-2 text-sm">
      {description}
    </div>
  </a>
</HoverCardContent>
