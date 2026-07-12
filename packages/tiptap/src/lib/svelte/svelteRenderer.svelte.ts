/* eslint-disable @typescript-eslint/no-explicit-any */
/** biome-ignore-all lint/suspicious/noExplicitAny: uses a lot of as any bc its generic */

import type { NodeViewProps } from "@tiptap/core";
import { type Component, mount, unmount } from "svelte";

interface RendererOptions<
  Props extends Record<string, any> = NodeViewProps,
  Context extends Map<any, any> = Map<any, any>,
> {
  element: HTMLElement;
  props: Props;
  context: Context;
  elementTag?: keyof HTMLElementTagNameMap;
}

export class SvelteRenderer<
  Props extends Record<string, any> = NodeViewProps,
  C extends Component<Props> = Component<Props>,
  Context extends Map<any, any> = Map<any, any>,
> {
  component: ReturnType<C>;

  props: Props;

  dom: HTMLElement;

  constructor(
    component: C,
    { element, props, context, elementTag = "div" }: RendererOptions<Props, Context>,
  ) {
    const target = element.appendChild(document.createElement(elementTag));
    const propsState = $state(props);
    this.props = propsState;

    this.component = mount(component, {
      context,
      props: propsState,
      target,
    }) as ReturnType<C>;

    this.dom = target;
    this.dom.classList.add("svelte-renderer");
  }

  updateProps(props: Partial<Props>): void {
    Object.entries(props).forEach(([key, value]) => {
      // @ts-expect-error - this is a hack, but its fine
      this.props[key] = value;
    });
  }

  updateAttributes(attributes: Record<string, string>): void {
    Object.keys(attributes).forEach((key) => {
      this.dom.setAttribute(key, attributes[key]);
    });
  }

  destroy(): void {
    unmount(this.component);
  }
}
