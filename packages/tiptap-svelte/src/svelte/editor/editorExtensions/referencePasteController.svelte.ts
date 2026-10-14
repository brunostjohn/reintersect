import type { ReferenceDisplay } from "@reintersect/tiptap/isomorphic";
import type { Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import type { ComponentProps } from "svelte";
import type { Contexts } from "#lib/svelte/index.ts";
import type { ReferencePasteChooseMethod } from "#svelte/editor/suggestions/referencePasteMenu/index.ts";
import type { OpenReferencePaste } from "./referencePasteState";
import { autoUpdate, type VirtualElement } from "@floating-ui/dom";
import { IsPhone } from "@reintersect/ui";
import {
  fallbackClientRect,
  getSuggestionAppendTarget,
  updateFloatingPosition,
} from "#svelte/editor/suggestions/floatingPosition.ts";
import {
  ReferencePasteMenu,
  ReferencePasteSheet,
} from "#svelte/editor/suggestions/referencePasteMenu/index.ts";
import { SvelteRenderer } from "#svelte/SvelteRenderer.svelte.ts";
import { referencePasteKey } from "./referencePasteState";
import { useSuggestionState } from "./suggestionState.svelte";

type ReferencePasteComponent = typeof ReferencePasteMenu;

type ReferencePasteProps = ComponentProps<ReferencePasteComponent>;

interface ReferencePasteMount {
  container: HTMLElement;
  renderer: SvelteRenderer<ReferencePasteComponent, ReferencePasteProps>;
  reference: VirtualElement;
  cleanups: Array<() => void>;
}

interface ReferencePasteControllerOptions {
  contexts: Contexts;
  editor: Editor;
  onChoose: (display: ReferenceDisplay, method: ReferencePasteChooseMethod) => void;
  onDismiss: () => void;
}

const targetRect = (view: EditorView, to: number) => {
  const { bottom, left, right, top } = view.coordsAtPos(to);

  return {
    bottom,
    height: bottom - top,
    left,
    right,
    toJSON: () => ({}),
    top,
    width: right - left,
    x: left,
    y: top,
  } as DOMRect;
};

const isSameOpening = (open: OpenReferencePaste, previous: OpenReferencePaste | null) =>
  previous !== null && previous.href === open.href && previous.from === open.from;

export const createReferencePasteController = ({
  contexts,
  editor,
  onChoose,
  onDismiss,
}: ReferencePasteControllerOptions) => {
  const suggestionState = useSuggestionState();
  const runtime: { mount: ReferencePasteMount | null } = { mount: null };
  const suggestionId = () => `${editor.storage.editorId?.id ?? ""}-referencepaste`;

  const unmount = () => {
    const { mount } = runtime;
    if (!mount) return;

    runtime.mount = null;
    mount.cleanups.forEach((cleanup) => {
      cleanup();
    });
    mount.renderer.destroy();
    mount.container.remove();
    suggestionState.detachSuggestion(suggestionId());
  };

  const chooseHighlighted = (method: ReferencePasteChooseMethod) => {
    const display = runtime.mount?.renderer.component.highlighted();
    if (display) onChoose(display, method);
  };

  const listenOutside = (container: HTMLElement) => {
    const onPointerDown = ({ target }: PointerEvent) => {
      if (!(target instanceof Node)) return;
      if (editor.view.dom.contains(target) || container.contains(target)) return;

      chooseHighlighted("away");
    };
    const onBlur = ({ event }: { event: FocusEvent }) => {
      if (event.relatedTarget instanceof Node && container.contains(event.relatedTarget)) return;

      chooseHighlighted("away");
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    editor.on("blur", onBlur);

    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      editor.off("blur", onBlur);
    };
  };

  const mount = (open: OpenReferencePaste) => {
    const container = document.createElement("div");
    container.style.position = "fixed";
    container.style.width = "max-content";
    getSuggestionAppendTarget(editor).appendChild(container);

    const phone = new IsPhone().current;
    const component: ReferencePasteComponent = phone ? ReferencePasteSheet : ReferencePasteMenu;
    const renderer = new SvelteRenderer<ReferencePasteComponent, ReferencePasteProps>(component, {
      context: contexts,
      element: container,
      props: { attrs: open.attrs, preferred: open.preferred, onChoose, onDismiss },
    });
    const reference: VirtualElement = {
      contextElement: editor.view.dom,
      getBoundingClientRect: () => {
        const current = referencePasteKey.getState(editor.view.state);

        return current ? targetRect(editor.view, current.to) : fallbackClientRect();
      },
    };

    runtime.mount = { container, renderer, reference, cleanups: [] };
    suggestionState.attachSuggestion(suggestionId(), true);
    if (phone) return;

    runtime.mount.cleanups.push(
      listenOutside(container),
      autoUpdate(reference, container, () => {
        updateFloatingPosition(reference, container);
      }),
    );
    updateFloatingPosition(reference, container);
  };

  return {
    chooseHighlighted,
    destroy: unmount,
    handleKeyDown: (event: KeyboardEvent) =>
      runtime.mount?.renderer.component.onKeyDown({ event }) ?? false,
    update: (view: EditorView, previousState: EditorState) => {
      const open = referencePasteKey.getState(view.state) ?? null;
      const previous = referencePasteKey.getState(previousState) ?? null;
      if (!open) {
        unmount();
        return;
      }

      if (!(runtime.mount && isSameOpening(open, previous))) {
        unmount();
        mount(open);
        return;
      }

      if (open.attrs !== previous?.attrs) runtime.mount.renderer.updateProps({ attrs: open.attrs });
    },
  };
};
