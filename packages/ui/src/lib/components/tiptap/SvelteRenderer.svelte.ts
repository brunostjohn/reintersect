import { mount, unmount, type Component } from "svelte";
import type { NodeViewProps } from "@tiptap/core";

interface RendererOptions<Props extends Record<string, any> = NodeViewProps> {
  element: HTMLElement;
  props: Props;
}

export class SvelteRenderer<
  C extends Component<Props>,
  Props extends Record<string, any> = NodeViewProps,
> {
  component: ReturnType<C>;

  props: Props;

  dom: HTMLElement;

  constructor(component: C, { element, props }: RendererOptions<Props>) {
    const target = element.appendChild(document.createElement("div"));
    const propsState = $state(props);
    this.props = propsState;

    this.component = mount(component, {
      target,
      props: propsState,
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
