import type { MarkViewProps, MarkViewRenderer, MarkViewRendererOptions } from "@tiptap/core";
import type { Component } from "svelte";
import type { Contexts } from "#lib/svelte/types.ts";
import { MarkView } from "@tiptap/core";
import { Array, String } from "effect";
import { TIPTAP_MARK_VIEW } from "#lib/svelte/keys.ts";
import { SvelteRenderer } from "#lib/svelte/svelteRenderer.svelte.ts";

export const MARK_VIEW_CONTENT_SELECTOR = "[data-mark-view-content]";

export interface SvelteMarkViewContextProps {
  markViewContentRef: (element: HTMLElement | null) => void;
}

export interface SvelteMarkViewRendererOptions extends MarkViewRendererOptions {
  as?: keyof HTMLElementTagNameMap;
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
    const contentDOMElement = document.createElement("span");
    const markViewContentRef: SvelteMarkViewContextProps["markViewContentRef"] = (element) => {
      if (element && !element.contains(contentDOMElement)) {
        element.appendChild(contentDOMElement);
      }
    };

    this.contentDOMElement = contentDOMElement;
    this.renderer = new SvelteRenderer(component, {
      element: document.createElement(as),
      elementTag: as,
      props: componentProps,
      context: new Map([[TIPTAP_MARK_VIEW, { markViewContentRef }], ...(contexts ?? [])]),
    });
    this.renderer.dom.classList.add(
      `mark-${props.mark.type.name}`,
      ...Array.filter(className.split(" "), String.isNonEmpty),
    );
    markViewContentRef(
      this.renderer.dom.querySelector<HTMLElement>(MARK_VIEW_CONTENT_SELECTOR) ?? this.renderer.dom,
    );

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
