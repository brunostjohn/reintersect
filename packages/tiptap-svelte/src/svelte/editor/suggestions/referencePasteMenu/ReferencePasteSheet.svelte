<script lang="ts">
  import type { ExternalReferenceAttrs, ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
  import type {
    ReferencePasteChooseMethod,
    ReferencePasteKeyDownProps,
  } from "./referencePasteItems";
  import { m } from "@reintersect/copy/messages";
  import { cn, Drawer } from "@reintersect/ui";
  import ReferencePasteChipPreview from "./ReferencePasteChipPreview.svelte";
  import { REFERENCE_PASTE_ITEMS } from "./referencePasteItems";

  interface Props {
    attrs: ExternalReferenceAttrs | undefined;
    preferred?: ReferenceDisplay;
    onChoose: (display: ReferenceDisplay, method: ReferencePasteChooseMethod) => void;
    onDismiss: () => void;
  }

  const { attrs, preferred = "chip", onChoose, onDismiss }: Props = $props();

  let open = $state(true);

  const choose = (display: ReferenceDisplay, method: ReferencePasteChooseMethod) => {
    if (!open) return;

    open = false;
    onChoose(display, method);
  };

  const keep = () => {
    if (!open) return;

    open = false;
    onDismiss();
  };

  export const highlighted = () => preferred;

  export const onKeyDown = ({ event }: ReferencePasteKeyDownProps) => {
    if (event.key !== "Escape") return false;

    keep();
    return true;
  };
</script>

<Drawer.Root
  {open}
  onOpenChange={(next) => {
    if (!next) choose(preferred, "away");
  }}
  fixed
  repositionInputs={false}
  shouldScaleBackground={false}
>
  <Drawer.Content
    class="px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
    data-testid="reference-paste-menu"
    onEscapeKeydown={(event) => {
      event.preventDefault();
      keep();
    }}
  >
    <Drawer.Title class="sr-only">{m.editor_references_paste_menu_label()}</Drawer.Title>
    <div role="menu" aria-label={m.editor_references_paste_menu_label()} class="flex flex-col">
      {#each REFERENCE_PASTE_ITEMS as item (item.display)}
        <button
          type="button"
          role="menuitem"
          data-display={item.display}
          data-highlighted={item.display === preferred ? "" : undefined}
          class={cn(
            "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-base text-primary outline-none transition-colors hover:bg-muted/50",
            item.display === preferred && "bg-muted/50",
          )}
          onclick={() => choose(item.display, "pointer")}
        >
          <item.icon class="size-5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span class="min-w-0 flex-1">
            <span class="block truncate">{item.label}</span>
            {#if item.display === "chip" && attrs}
              <ReferencePasteChipPreview
                {attrs}
                description={item.description}
                class="text-[13px]"
              />
            {:else}
              <span class="block truncate text-[13px] text-muted-foreground">
                {item.description}
              </span>
            {/if}
          </span>
        </button>
      {/each}
    </div>
  </Drawer.Content>
</Drawer.Root>
