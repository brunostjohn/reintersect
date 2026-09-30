<script lang="ts">
  import type { Snippet } from "svelte";
  import type { StreamdownProps } from "svelte-streamdown";
  import { parseExternalReferenceUrl } from "@reintersect/tiptap/isomorphic";
  import { ExternalReferenceNode, ReferenceBlockNode } from "@reintersect/tiptap-svelte";
  import { useStreamdown } from "svelte-streamdown";
  import AgentSharedCallLink from "./AgentSharedCallLink.svelte";
  import { agentCallLink, isStandaloneLink } from "./agentCallLinks";

  interface Props {
    token: Parameters<NonNullable<StreamdownProps["link"]>>[0]["token"];
    children: Snippet;
    href?: string | null;
  }

  const { token, children, href: validatedHref }: Props = $props();

  const streamdown = useStreamdown();

  const complete = $derived(streamdown.content.includes(token.raw));
  const reference = $derived(complete ? parseExternalReferenceUrl(token.href) : undefined);
  const call = $derived(complete && !reference ? agentCallLink(token.href) : undefined);
  const standalone = $derived(
    call !== undefined && isStandaloneLink(streamdown.content, token.raw),
  );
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

{#snippet link()}
  <a
    {href}
    target={relative ? undefined : "_blank"}
    rel={relative ? undefined : "noopener noreferrer"}
    title={token.title ?? undefined}
    class={streamdown.theme.link.base}
  >
    {@render children()}
  </a>
{/snippet}

{#if reference && plainLabel}
  <ExternalReferenceNode {...reference} {label} />
{:else if call?.kind === "app" && plainLabel && standalone}
  <span class="my-2 block">
    <ReferenceBlockNode {...call.attrs} />
  </span>
{:else if call?.kind === "app" && plainLabel}
  <ExternalReferenceNode {...call.attrs} {label} />
{:else if call?.kind === "share" && plainLabel && href}
  <AgentSharedCallLink href={call.href} {label} {standalone} fallback={link} />
{:else}
  {@render link()}
{/if}
