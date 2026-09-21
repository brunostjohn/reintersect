<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StreamdownProps } from "svelte-streamdown";
  import { parseExternalReferenceUrl } from "@reintersect/tiptap/isomorphic";
  import { ExternalReferenceNode } from "@reintersect/tiptap-svelte";
  import { useStreamdown } from "svelte-streamdown";

  interface Props {
    token: Parameters<NonNullable<StreamdownProps["link"]>>[0]["token"];
    children: Snippet;
    href?: string | null;
  }

  const { token, children, href: validatedHref }: Props = $props();

  const streamdown = useStreamdown();

  const complete = $derived(streamdown.content.includes(token.raw));
  const reference = $derived(complete ? parseExternalReferenceUrl(token.href) : undefined);
  const plainLabel = $derived(token.tokens.every((part) => part.type === "text"));
  const label = $derived(
    token.text === token.href || token.text === reference?.identifier ? undefined : token.text,
  );
  const relative = $derived(token.href.startsWith("/"));
  const href = $derived.by(() => {
    if (!complete) return undefined;

    return relative ? token.href : (validatedHref ?? undefined);
  });
</script>

{#if reference && plainLabel}
  <ExternalReferenceNode {...reference} {label} />
{:else}
  <a
    {href}
    target={relative ? undefined : "_blank"}
    rel={relative ? undefined : "noopener noreferrer"}
    title={token.title ?? undefined}
    class={streamdown.theme.link.base}
  >
    {@render children()}
  </a>
{/if}
