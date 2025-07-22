import { mount, unmount, type Component } from "svelte";
import type { NodeViewProps } from "@tiptap/core";

interface RendererOptions<
  Props extends Record<string, any> = NodeViewProps,
  Context extends Map<any, any> = Map<any, any>,
> {
  element: HTMLElement;
  props: Props;
  context: Context;
}

export class SvelteRenderer<
  C extends Component<Props>,
  Props extends Record<string, any> = NodeViewProps,
  Context extends Map<any, any> = Map<any, any>,
> {
  component: ReturnType<C>;

  props: Props;

  dom: HTMLElement;

  constructor(component: C, { element, props, context }: RendererOptions<Props, Context>) {
    const target = element.appendChild(document.createElement("div"));
    const propsState = $state(props);
    this.props = propsState;

    this.component = mount(component, {
      target,
      props: propsState,
      context,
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
