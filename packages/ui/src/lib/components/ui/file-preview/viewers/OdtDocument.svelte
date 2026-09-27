<script lang="ts">
  import type { Attachment } from "svelte/attachments";
  import type { FilePreviewFailureReason } from "#lib/components/ui/file-preview/types.js";
  import { Effect } from "effect";
  import { loadOdtHtml } from "#lib/components/ui/file-preview/loaders/odt.js";
  import { cn } from "#lib/utils.js";

  interface Props {
    bytes: Uint8Array;
    onfailure: (reason: FilePreviewFailureReason) => void;
    variant?: "reader" | "page";
  }

  const { bytes, onfailure, variant = "reader" }: Props = $props();

  let html = $state<string>();

  const load: Attachment<HTMLElement> = () =>
    Effect.runCallback(
      loadOdtHtml(bytes).pipe(
        Effect.flatMap((value) =>
          Effect.sync(() => {
            html = value;
          }),
        ),
        Effect.catchTags({
          FilePreviewLibraryLoadError: () => Effect.sync(() => onfailure("library_load")),
          FilePreviewDecodeError: () => Effect.sync(() => onfailure("decode")),
        }),
      ),
    );
</script>

<article
  class={cn(
    "file-preview-odt text-sm leading-relaxed",
    variant === "page" ? "bg-white p-[72px] text-neutral-900" : "text-foreground p-6",
  )}
  {@attach load}
>
  {#if html !== undefined}
    {@html html}
  {/if}
</article>

<style>
  .file-preview-odt :global {
    > * + * {
      margin-top: 0.75em;
    }

    h1,
    h2,
    h3,
    h4,
    h5,
    h6 {
      font-weight: 600;
      line-height: 1.3;
    }

    h1 {
      font-size: 1.5em;
    }

    h2 {
      font-size: 1.25em;
    }

    h3 {
      font-size: 1.125em;
    }

    ul,
    ol {
      padding-left: 1.5em;
    }

    ul {
      list-style: disc;
    }

    ol {
      list-style: decimal;
    }

    li + li {
      margin-top: 0.25em;
    }

    a {
      color: hsl(var(--primary));
      text-decoration: underline;
    }

    table {
      border-collapse: collapse;
      width: 100%;
    }

    th,
    td {
      border: 1px solid hsl(var(--border));
      padding: 0.375em 0.625em;
      text-align: left;
      vertical-align: top;
    }

    img {
      max-width: 100%;
      height: auto;
    }
  }
</style>
