<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import { expect, waitFor } from "storybook/test";
  import ReplyComposerEditor from "./ReplyComposerEditor.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Post view/Reply composer editor",
    component: ReplyComposerEditor,
  });

  const verifyScrollBoundary = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const viewport = canvasElement.querySelector<HTMLElement>("[data-scroll-area-viewport]");
    if (!viewport) throw new Error("Reply composer viewport did not render");

    await waitFor(() => {
      expect(getComputedStyle(viewport).overscrollBehavior).toBe("none");
      expect(viewport.scrollHeight).toBeGreaterThan(viewport.clientHeight);
      viewport.scrollTop = 40;
      expect(viewport.scrollTop).toBeGreaterThan(0);
    });
  };
</script>

<script lang="ts">
  import { Tooltip } from "@reintersect/ui";
</script>

{#snippet preview(content: string, maximized = false)}
  <Tooltip.Provider>
    <div class="@container w-full bg-background text-foreground">
      <div class="composer-box composer-expanded relative rounded-3xl border p-3">
        <ReplyComposerEditor availableHeight={800} chromeHeight={80} canExpand {maximized}>
          <textarea
            aria-label="Reply"
            class="tiptap w-full resize-none bg-transparent px-5 text-sm leading-6 outline-none"
            rows={Math.max(1, content.split("\n").length)}
            value={content}
          ></textarea>
        </ReplyComposerEditor>
      </div>
    </div>
  </Tooltip.Provider>
{/snippet}

<Story asChild name="Empty">{@render preview("")}</Story>

<Story asChild name="Populated">{@render preview("Here is the context for the next step.")}</Story>

<Story asChild name="Overflowing" play={verifyScrollBoundary}>
  {@render preview(Array.from({ length: 40 }, (_, index) => `Draft paragraph ${index + 1}`).join("\n"))}
</Story>

<Story asChild name="Expanded" play={verifyScrollBoundary}>
  {@render preview(Array.from({ length: 40 }, (_, index) => `Draft paragraph ${index + 1}`).join("\n"), true)}
</Story>

<Story asChild name="Loading reply target">
  <p role="status">Loading reply target…</p>
  {@render preview("Keep writing while the reply target loads.")}
</Story>

<Story asChild name="Send failed">
  <p role="alert">Reply could not be sent. Try again.</p>
  {@render preview("The draft remains available to edit and retry.", true)}
</Story>
