<script lang="ts">
  import { useViewerContent } from "@reintersect/connect-svelte/content";
  import { connectViewMentionKey } from "@reintersect/effect/schema/connectView";
  import { toMentionable } from "@reintersect/tiptap/isomorphic";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import { cn } from "@reintersect/ui/utils";
  import { Match, Option, pipe, Record } from "effect";

  interface Props {
    props: { readonly [name: string]: string | undefined };
  }

  const { props: attributes }: Props = $props();

  const viewer = useViewerContent();

  const mention = $derived(
    pipe(
      Option.all({
        itemType: Option.fromNullable(toMentionable(attributes.type ?? "")),
        id: Option.fromNullable(attributes.id),
      }),
      Option.flatMap((key) =>
        Record.get(viewer?.resources.mentions ?? {}, connectViewMentionKey(key)),
      ),
      Option.getOrUndefined,
    ),
  );

  const label = $derived(
    mention === undefined
      ? ""
      : Match.value(mention).pipe(
          Match.when({ kind: "post" }, ({ title }) => title),
          Match.when({ kind: "hidden" }, (hidden) => hidden.label),
          Match.orElse(({ name }) => name),
        ),
  );
</script>

{#if mention !== undefined}
  <span
    data-mention-type={mention.kind}
    class={cn(
      "mention-chip notiptap inline-flex h-[1lh] max-w-full -translate-y-[0.1em] items-center gap-1 rounded-md border border-border/80 bg-muted/80 px-1.5 align-middle font-normal leading-[inherit]",
      mention.kind === "hidden" ? "text-muted-foreground" : "text-foreground/85",
    )}
  >
    {#if mention.kind === "person"}
      <span class="flex shrink-0" aria-hidden="true">
        <FacehashAvatar
          id={attributes.id ?? mention.name}
          name={mention.name}
          imageUrl={viewer?.resolveUrl(mention.avatarUrl) ?? mention.avatarUrl}
          sizes="14px"
          class="size-3.5"
        />
      </span>
    {:else if mention.kind !== "hidden"}
      <span aria-hidden="true" class="text-muted-foreground">#</span>
    {/if}
    <span class="truncate">{label}</span>
  </span>
{/if}
