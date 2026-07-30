import type { MarkViewProps, MarkViewRenderer, MarkViewRendererOptions } from "@tiptap/core";
import type { Component } from "svelte";
import type { Contexts } from "#lib/svelte/types.ts";
import { MarkView } from "@tiptap/core";
import { TIPTAP_MARK_VIEW } from "#lib/svelte/keys.ts";
import { SvelteRenderer } from "#lib/svelte/svelteRenderer.svelte.ts";

export interface SvelteMarkViewContextProps {
  markViewContentRef: (element: HTMLElement | null) => void;
}

export interface SvelteMarkViewRendererOptions extends MarkViewRendererOptions {
  as?: string;
  className?: string;
  attrs?: Record<string, string>;
}

export class SvelteMarkView extends MarkView<
  Component<MarkViewProps>,
  SvelteMarkViewRendererOptions
> {
  renderer: SvelteRenderer<MarkViewProps, Component<MarkViewProps>>;
  contentDOMElement: HTMLElement;

  constructor(
    component: Component<MarkViewProps>,
    props: MarkViewProps,
    contexts: Contexts | undefined,
    options?: Partial<SvelteMarkViewRendererOptions>,
  ) {
    super(component, props, options);

    const { as = "span", attrs, className = "" } = options || {};
    const componentProps = {
      ...props,
      updateAttributes: this.updateAttributes.bind(this),
    } satisfies MarkViewProps;

    this.contentDOMElement = document.createElement("span");

    const markViewContentRef: SvelteMarkViewContextProps["markViewContentRef"] = (el) => {
      if (el && !el.contains(this.contentDOMElement)) {
        el.appendChild(this.contentDOMElement);
      }
    };

    const context = new Map();
    context.set(TIPTAP_MARK_VIEW, {
      markViewContentRef,
    });

    [...(contexts?.entries() ?? [])].forEach(([key, value]) => {
      context.set(key, value);
    });

    this.renderer = new SvelteRenderer(component, {
      element: this.contentDOMElement,
      props: componentProps,
      context,
    });

    if (attrs) {
      this.renderer.updateAttributes(attrs);
    }
  }

  get dom() {
    return this.renderer.dom;
  }

  get contentDOM() {
    return this.contentDOMElement;
  }

  destroy() {
    this.renderer.destroy();
  }
}

export const SvelteMarkViewRenderer =
  (
    component: Component<MarkViewProps>,
    contexts: Contexts | undefined,
    options?: Partial<SvelteMarkViewRendererOptions>,
  ): MarkViewRenderer =>
  (props): SvelteMarkView =>
    new SvelteMarkView(component, props, contexts, options);
