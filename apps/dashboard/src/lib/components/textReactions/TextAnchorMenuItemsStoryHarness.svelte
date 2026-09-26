<script lang="ts">
  import Link from "@lucide/svelte/icons/link";
  import { DropdownContextMenu } from "@reintersect/ui";
  import { untrack } from "svelte";
  import { provideQuoteComposer } from "$lib/components/teams/postView/quoteComposer.svelte";
  import { ThreadComposerState } from "$lib/components/teams/postView/threadComposerState.svelte";
  import { provideSelectionAnchor } from "./selectionAnchor.svelte";
  import TextAnchorMenuItems from "./TextAnchorMenuItems.svelte";

  interface Props {
    selection?: boolean;
    quoteComposer?: boolean;
  }

  const { selection = true, quoteComposer = true }: Props = $props();

  provideSelectionAnchor();
  if (untrack(() => quoteComposer)) provideQuoteComposer(new ThreadComposerState());

  const openMenuOver = (body: HTMLElement) => {
    const highlighted = body.querySelector("strong");
    if (!highlighted?.firstChild) return;

    if (selection) {
      const range = document.createRange();
      const documentSelection = document.getSelection();

      range.selectNodeContents(highlighted.firstChild);
      documentSelection?.removeAllRanges();
      documentSelection?.addRange(range);
    }

    const frame = requestAnimationFrame(() => {
      const rect = highlighted.getBoundingClientRect();
      highlighted.dispatchEvent(
        new MouseEvent("contextmenu", {
          bubbles: true,
          cancelable: true,
          clientX: rect.left + rect.width / 2,
          clientY: rect.top + rect.height / 2,
        }),
      );
    });

    return () => cancelAnimationFrame(frame);
  };
</script>

<div class="mx-auto flex max-w-xl flex-col gap-6 px-4 pb-8 pt-12">
  <DropdownContextMenu.Root exclusive>
    <DropdownContextMenu.Area>
      <article class="rounded-lg border bg-card p-5 text-card-foreground">
        <p class="mb-3 text-sm font-medium">Priya Shah</p>
        <div
          {@attach openMenuOver}
          class="tiptapEditor space-y-3 text-[15px] leading-relaxed"
          data-anchor-kind="post"
          data-anchor-id="post-story"
          data-anchor-post-id="post-story"
          data-anchor-team-id="team-story"
        >
          <p>
            We should ship the onboarding checklist <strong>before the Friday launch review</strong>
            so the team can walk through it together.
          </p>
          <p>Anything that slips moves to the next sprint.</p>
        </div>
      </article>
    </DropdownContextMenu.Area>
    <DropdownContextMenu.Content>
      <TextAnchorMenuItems />
      <DropdownContextMenu.Item closeOnSelect>
        <Link class="mr-2 size-4" />
        Copy link
      </DropdownContextMenu.Item>
    </DropdownContextMenu.Content>
  </DropdownContextMenu.Root>
</div>
