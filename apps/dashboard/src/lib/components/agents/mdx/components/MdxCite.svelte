<script module lang="ts">
  import { Option } from "effect";

  const hostnameOf = Option.liftThrowable((value: string) => new URL(value).hostname);
</script>

<script lang="ts">
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
  import { ReferenceChip } from "@reintersect/tiptap-svelte";
  import { analytics } from "$lib/analytics";
  import { isAllowedAgentLink } from "$lib/components/agents/mdx/agentHrefPolicy";
  import { getCitationContext } from "$lib/components/agents/mdx/citationContext";

  interface Props {
    props: Record<string, unknown>;
  }

  const { props: attributes }: Props = $props();

  const citations = getCitationContext();

  const url = $derived(stringAttr(attributes.url));
  const allowedUrl = $derived(url !== undefined && isAllowedAgentLink(url) ? url : undefined);
  const hostname = $derived(
    allowedUrl === undefined ? "" : Option.getOrElse(hostnameOf(allowedUrl), () => ""),
  );
  const attrs = $derived(
    allowedUrl === undefined ? undefined : parseReferenceUrl(allowedUrl, { appOrigins: [] }),
  );
  const citation = $derived(url === undefined ? undefined : citations?.().get(url));
</script>

{#if attrs}
  <ReferenceChip
    {attrs}
    size="compact"
    fallback={{
      title: citation?.title ?? hostname,
      siteName: hostname,
      publishedAt: citation?.publishedDate,
    }}
    class="notiptap ml-0.5 align-middle"
    onOpen={() =>
      analytics.capture("reference_preview_opened", {
        provider: attrs.provider,
        opened_from: "cite",
      })}
  />
{:else if allowedUrl !== undefined && hostname !== ""}
  <a
    href={allowedUrl}
    target="_blank"
    rel="noopener noreferrer"
    data-agent-citation
    class="notiptap ml-0.5 text-muted-foreground underline underline-offset-2"
    >{hostname}</a
  >
{/if}
