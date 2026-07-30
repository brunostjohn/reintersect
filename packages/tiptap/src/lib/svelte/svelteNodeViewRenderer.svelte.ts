/* eslint-disable @typescript-eslint/no-explicit-any */
/** biome-ignore-all lint/suspicious/noExplicitAny: uses a lot of as any bc its generic */

import type {
  DecorationWithType,
  NodeViewProps,
  NodeViewRenderer,
  NodeViewRendererOptions,
} from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { Decoration, DecorationSource } from "@tiptap/pm/view";
import type { Component } from "svelte";
import type { Contexts } from "#lib/svelte/types.ts";
import { type Editor, getRenderedAttributes, NodeView } from "@tiptap/core";
import { TIPTAP_NODE_VIEW } from "#lib/svelte/keys.ts";
import { SvelteRenderer } from "#lib/svelte/svelteRenderer.svelte.ts";

type Invariant = (condition: unknown, message?: string) => asserts condition;

export const invariant: Invariant = (condition: unknown, msg?: string) => {
  if (!condition) {
    throw new Error(msg);
  }
};

interface RendererUpdateProps {
  oldNode: ProseMirrorNode;
  oldDecorations: readonly Decoration[];
  oldInnerDecorations: DecorationSource;
  newNode: ProseMirrorNode;
  newDecorations: readonly Decoration[];
  newInnerDecorations: DecorationSource;
  updateProps: () => void;
}

interface AttrPropsCallbackOptions {
  node: ProseMirrorNode;
  HTMLAttributes: Record<string, any>;
}

type AttrProps =
  | Record<string, string>
  | ((props: AttrPropsCallbackOptions) => Record<string, string>);

export interface SvelteNodeViewRendererOptions extends NodeViewRendererOptions {
  update: ((props: RendererUpdateProps) => boolean) | null;
  as?: string;
  attrs?: AttrProps;
}

export class SvelteNodeView extends NodeView<
  Component<NodeViewProps>,
  Editor,
  SvelteNodeViewRendererOptions & { context: Map<any, any> }
> {
  declare renderer: SvelteRenderer<NodeViewProps, Component<NodeViewProps>>;

  declare contentDOMElement: HTMLElement | null;

  override mount(): void {
    const Component = this.component;

    const props = $state<NodeViewProps>({
      decorations: this.decorations as DecorationWithType[],
      deleteNode: () => this.deleteNode(),
      editor: this.editor,
      extension: this.extension,
      getPos: () => this.getPos(),
      HTMLAttributes: this.HTMLAttributes,
      innerDecorations: this.innerDecorations,
      node: this.node,
      selected: false,
      updateAttributes: (attributes = {}) => this.updateAttributes(attributes),
      view: this.view,
    });

    this.contentDOMElement = this.node.isLeaf
      ? null
      : document.createElement(this.node.isInline ? "span" : "div");

    if (this.contentDOMElement) {
      // For some reason the whiteSpace prop is not inherited properly in Chrome and Safari
      // With this fix it seems to work fine
      // See: https://github.com/ueberdosis/tiptap/issues/1197
      this.contentDOMElement.style.whiteSpace = "inherit";
    }

    const context = new Map();
    context.set(TIPTAP_NODE_VIEW, {
      onDragStart: this.onDragStart.bind(this),
    });
    [...(this.options?.context?.entries() ?? [])].forEach(([key, value]) => {
      context.set(key, value);
    });

    const as = this.options.as ?? (this.node.isInline ? "span" : "div");
    const target = document.createElement(as);
    target.classList.add(`node-${this.node.type.name}`);

    this.handleSelectionUpdate = this.handleSelectionUpdate.bind(this);
    this.editor.on("selectionUpdate", this.handleSelectionUpdate);

    this.renderer = new SvelteRenderer(Component, {
      context,
      element: target,
      elementTag: this.node.isInline ? "span" : "div",
      props,
    });

    this.appendContendDom();
    this.updateElementAttributes();
  }

  private appendContendDom() {
    const contentElement = this.dom.querySelector("[data-node-view-content]");

    if (
      this.contentDOMElement &&
      contentElement &&
      !contentElement.contains(this.contentDOMElement)
    ) {
      contentElement.appendChild(this.contentDOMElement);
    }
  }

  override get dom() {
    invariant(
      this.renderer.dom.firstElementChild?.hasAttribute("data-node-view-wrapper"),
      "Please use the NodeViewWrapper component for your node view.",
    );

    return this.renderer.dom;
  }

  override get contentDOM() {
    if (this.node.isLeaf) {
      return null;
    }

    return this.contentDOMElement;
  }

  handleSelectionUpdate() {
    const { from, to } = this.editor.state.selection;
    const pos = this.getPos();

    if (typeof pos !== "number") {
      return;
    }

    if (from <= pos && to >= pos + this.node.nodeSize) {
      if (this.renderer.props.selected) {
        return;
      }

      this.selectNode();
    } else {
      if (!this.renderer.props.selected) {
        return;
      }

      this.deselectNode();
    }
  }

  update(
    node: ProseMirrorNode,
    decorations: readonly Decoration[],
    innerDecorations: DecorationSource,
  ): boolean {
    const updateProps = (props: Partial<NodeViewProps>) => {
      this.renderer.updateProps(props);

      if (typeof this.options.attrs === "function") {
        this.updateElementAttributes();
      }
    };

    if (typeof this.options.update === "function") {
      const oldNode = this.node;
      const oldDecorations = this.decorations;
      const oldInnerDecorations = this.innerDecorations;

      this.node = node;
      this.decorations = decorations;
      this.innerDecorations = innerDecorations;

      return this.options.update({
        newDecorations: decorations,
        newInnerDecorations: innerDecorations,
        newNode: node,
        oldDecorations,
        oldInnerDecorations,
        oldNode,
        updateProps: () =>
          updateProps({
            decorations: decorations as DecorationWithType[],
            innerDecorations,
            node,
          }),
      });
    }

    if (node.type !== this.node.type) {
      return false;
    }

    if (
      node === this.node &&
      this.decorations === decorations &&
      this.innerDecorations === innerDecorations
    ) {
      return true;
    }

    this.node = node;
    this.decorations = decorations;
    this.innerDecorations = innerDecorations;

    updateProps({
      decorations: decorations as DecorationWithType[],
      innerDecorations,
      node,
    });

    return true;
  }

  selectNode(): void {
    this.renderer.updateProps({ selected: true });
    this.renderer.dom.classList.add("ProseMirror-selectednode");
  }

  deselectNode(): void {
    this.renderer.updateProps({ selected: false });
    this.renderer.dom.classList.remove("ProseMirror-selectednode");
  }

  destroy(): void {
    this.renderer.destroy();
    this.editor.off("selectionUpdate", this.handleSelectionUpdate);
    this.contentDOMElement = null;
  }

  /**
   * Update the attributes of the top-level element that holds the React component.
   * Applying the attributes defined in the `attrs` option.
   */
  updateElementAttributes() {
    if (this.options.attrs) {
      let attrsObj: Record<string, string> = {};
      if (typeof this.options.attrs === "function") {
        const extensionAttributes = this.editor.extensionManager.attributes;
        const HTMLAttributes = getRenderedAttributes(this.node, extensionAttributes);
        attrsObj = this.options.attrs({ HTMLAttributes, node: this.node });
      } else {
        attrsObj = this.options.attrs;
      }
      this.renderer.updateAttributes(attrsObj);
    }
  }
}

export const SvelteNodeViewRenderer =
  (
    component: Component<NodeViewProps>,
    contexts: Contexts | undefined,
    options?: Partial<SvelteNodeViewRendererOptions>,
  ): NodeViewRenderer =>
  (props): SvelteNodeView =>
    new SvelteNodeView(component, props, { ...options, context: contexts });

// biome-ignore lint/style/noDefaultExport: i dont remember why this is default exported. im going to fix this down the line
export default SvelteNodeViewRenderer;
