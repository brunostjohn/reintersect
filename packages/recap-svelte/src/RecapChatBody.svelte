<script lang="ts">
  import type { JSONContent } from "@tiptap/core";
  import {
    customEmojiAttrsOption,
    ExternalReferenceAttrsSchema,
    isSafeLinkHref,
    standardEmojiCharacter,
  } from "@reintersect/tiptap/isomorphic";
  import { useOptionalCustomEmojiAdapter } from "@reintersect/tiptap-svelte/customEmojiAdapter";
  import { CustomEmojiImage } from "@reintersect/ui/customEmojiImage";
  import { cn } from "@reintersect/ui/utils";
  import { Option, Schema } from "effect";
  import { mentionText } from "./recapChatContent";

  type Mark = NonNullable<JSONContent["marks"]>[number];

  interface Props {
    content: JSONContent;
    class?: string;
  }

  const { content, class: className }: Props = $props();

  const customEmoji = useOptionalCustomEmojiAdapter();

  const hrefAttrs = Schema.decodeUnknownOption(Schema.Struct({ href: Schema.String }));
  const nameAttrs = Schema.decodeUnknownOption(Schema.Struct({ name: Schema.String }));
  const startAttrs = Schema.decodeUnknownOption(Schema.Struct({ start: Schema.Number }));
  const referenceAttrs = Schema.decodeUnknownOption(ExternalReferenceAttrsSchema);

  const childrenOf = (node: JSONContent) => node.content ?? [];

  const textOf = (node: JSONContent): string => node.text ?? childrenOf(node).map(textOf).join("");

  const hrefOf = (mark: Mark) =>
    Option.getOrUndefined(
      Option.filter(
        Option.map(hrefAttrs(mark.attrs), ({ href }) => href),
        isSafeLinkHref,
      ),
    );

  const emojiOf = (node: JSONContent) =>
    Option.match(nameAttrs(node.attrs), {
      onNone: () => "",
      onSome: ({ name }) => Option.getOrElse(standardEmojiCharacter(name), () => `:${name}:`),
    });

  const startOf = (node: JSONContent) =>
    Option.getOrUndefined(Option.map(startAttrs(node.attrs), ({ start }) => start));
</script>

{#snippet marked(text: string, marks: readonly Mark[])}
  {#if marks.length === 0}
    {text}
  {:else}
    {@const [mark, ...rest] = marks}
    {@const href = mark.type === "link" ? hrefOf(mark) : undefined}
    {#if mark.type === "bold"}
      <strong>{@render marked(text, rest)}</strong>
    {:else if mark.type === "italic"}
      <em>{@render marked(text, rest)}</em>
    {:else if mark.type === "strike"}
      <s>{@render marked(text, rest)}</s>
    {:else if mark.type === "underline"}
      <u>{@render marked(text, rest)}</u>
    {:else if mark.type === "code"}
      <code class="rounded bg-muted px-1 py-0.5 font-mono text-[0.9em]">
        {@render marked(text, rest)}
      </code>
    {:else if href}
      <a
        {href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        class="underline underline-offset-2"
      >
        {@render marked(text, rest)}
      </a>
    {:else}
      {@render marked(text, rest)}
    {/if}
  {/if}
{/snippet}

{#snippet emojiImage(node: JSONContent)}
  {@const attrs = customEmojiAttrsOption(node.attrs)}
  {@const record = Option.isSome(attrs) ? customEmoji?.byId(attrs.value.id) : undefined}
  {#if record}
    <CustomEmojiImage
      src={record.src}
      srcset={record.srcset}
      sizes="22px"
      name={record.name}
      muted={record.deletedAt !== null}
    />
  {:else if Option.isSome(attrs)}
    :{attrs.value.name}:
  {/if}
{/snippet}

{#snippet reference(node: JSONContent)}
  {@const attrs = referenceAttrs(node.attrs)}
  {#if Option.isSome(attrs) && isSafeLinkHref(attrs.value.url)}
    <a
      href={attrs.value.url}
      target="_blank"
      rel="noopener noreferrer nofollow"
      class="underline underline-offset-2"
    >
      {attrs.value.title ?? attrs.value.url}
    </a>
  {/if}
{/snippet}

{#snippet children(parent: JSONContent)}
  {#each childrenOf(parent) as child, index (index)}
    {@render node(child)}
  {/each}
{/snippet}

{#snippet node(item: JSONContent)}
  {#if item.type === "text"}
    {@render marked(item.text ?? "", item.marks ?? [])}
  {:else if item.type === "paragraph" || item.type === "heading"}
    <p class={cn(item.type === "heading" && "font-semibold")}>{@render children(item)}</p>
  {:else if item.type === "bulletList"}
    <ul class="list-disc pl-5">
      {@render children(item)}
    </ul>
  {:else if item.type === "orderedList"}
    <ol class="list-decimal pl-5" start={startOf(item)}>
      {@render children(item)}
    </ol>
  {:else if item.type === "listItem"}
    <li>{@render children(item)}</li>
  {:else if item.type === "blockquote" || item.type === "quote"}
    <blockquote class="border-l-2 border-border pl-3 text-muted-foreground">
      {@render children(item)}
    </blockquote>
  {:else if item.type === "codeBlock"}
    <pre class="overflow-x-auto rounded-md bg-muted px-3 py-2 font-mono text-[13px]"><code
        >{textOf(item)}</code
      ></pre>
  {:else if item.type === "hardBreak"}
    <br>
  {:else if item.type === "horizontalRule"}
    <hr class="border-border">
  {:else if item.type === "mention"}
    {mentionText(item)}
  {:else if item.type === "emoji"}
    {emojiOf(item)}
  {:else if item.type === "customEmoji"}
    {@render emojiImage(item)}
  {:else if item.type === "externalReference" || item.type === "referenceBlock"}
    {@render reference(item)}
  {:else}
    {@render children(item)}
  {/if}
{/snippet}

<div
  data-recap-message-body
  class={cn("min-w-0 break-words text-sm leading-6 [&>*+*]:mt-1.5", className)}
>
  {@render children(content)}
</div>
