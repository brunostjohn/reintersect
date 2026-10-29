<script lang="ts">
  import type { SvelteMarkViewContextProps } from "#lib/svelte/svelteMarkViewRenderer.svelte.ts";
  import { getContext } from "svelte";
  import { TIPTAP_MARK_VIEW } from "#lib/svelte/keys.ts";

  const markView = getContext<SvelteMarkViewContextProps | undefined>(TIPTAP_MARK_VIEW);

  const attachContent = (element: HTMLElement) => {
    markView?.markViewContentRef(element);
  };
</script>

<span data-mark-view-content="" {@attach attachContent}></span>
