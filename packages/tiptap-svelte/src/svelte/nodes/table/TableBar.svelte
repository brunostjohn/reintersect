<script lang="ts">
  import type { Editor } from "@tiptap/core";
  import { Equal, Option } from "effect";
  import { editorDerived } from "#svelte/editorState/editorDerived.svelte.ts";
  import TableBarToolbar from "./TableBarToolbar.svelte";
  import { TableBarFocus } from "./tableBarFocus.svelte.ts";
  import { tableBarStatus } from "./tableBarStatus.ts";
  import { followSelectedTable } from "./tableFloating.ts";

  interface Props {
    editor: Editor;
    formatMenu?: boolean;
  }

  const { editor, formatMenu = false }: Props = $props();

  let bar: HTMLDivElement | null = $state(null);

  const focus = new TableBarFocus();
  const status = editorDerived({
    editor: () => editor,
    selector: tableBarStatus,
    equals: Equal.equals,
  });
  const shown = $derived(
    Option.filter(
      status.current,
      ({ editable, textRange }) => editable && focus.inside && !(formatMenu && textRange),
    ),
  );

  $effect(() => focus.track(editor));

  $effect(() => {
    const root = editor.view.dom;
    const focusBar = (event: KeyboardEvent) => {
      if (!(event.altKey && event.key === "F10")) return;

      Option.map(
        Option.fromNullable(bar?.querySelector<HTMLElement>("[data-table-bar-control]")),
        (control) => {
          event.preventDefault();
          control.focus();
        },
      );
    };

    root.addEventListener("keydown", focusBar);
    return () => root.removeEventListener("keydown", focusBar);
  });
</script>

{#if Option.isSome(shown)}
  <div
    bind:this={bar}
    data-table-bar
    {@attach followSelectedTable(editor)}
    class="invisible fixed left-0 top-0 z-50 w-max"
  >
    <TableBarToolbar {editor} status={shown.value} />
  </div>
{/if}
