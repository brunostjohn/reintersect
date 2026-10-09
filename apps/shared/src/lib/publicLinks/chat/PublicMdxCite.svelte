<script module lang="ts">
  import { Option, pipe } from "effect";

  const hostnameOf = Option.liftThrowable((value: string) => new URL(value).hostname);
</script>

<script lang="ts">
  import { stringAttr } from "@reintersect/agent-markdown-svelte";
  import { m } from "@reintersect/copy/messages";

  interface Props {
    props: { readonly [name: string]: unknown };
  }

  const { props: attributes }: Props = $props();

  const source = $derived(
    pipe(
      Option.fromNullable(stringAttr(attributes.url)),
      Option.filter((url) => url.startsWith("https://")),
      Option.flatMap((url) => Option.map(hostnameOf(url), (host) => ({ url, host }))),
      Option.getOrUndefined,
    ),
  );
</script>

{#if source !== undefined}
  <a
    href={source.url}
    target="_blank"
    rel="noopener noreferrer nofollow ugc"
    title={m.public_links_viewer_cite_label({ host: source.host })}
    aria-label={m.public_links_viewer_cite_label({ host: source.host })}
    data-agent-citation
    class="notiptap ml-0.5 inline-flex h-5 max-w-56 items-center rounded-full bg-muted px-2 align-middle text-xs font-normal text-muted-foreground no-underline transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
  >
    <span class="truncate">{source.host}</span>
  </a>
{/if}
