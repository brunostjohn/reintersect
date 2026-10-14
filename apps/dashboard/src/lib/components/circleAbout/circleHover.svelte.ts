import { on } from "svelte/events";
import { MemberHover } from "$lib/components/identity/memberHover.svelte";
import { usePrefetchIntent } from "$lib/prefetches/usePrefetchIntent.svelte";

export class CircleHover {
  readonly hover = new MemberHover();
  readonly #intent = usePrefetchIntent();

  get prefetching() {
    return this.#intent.active;
  }

  attach = (element: HTMLElement) => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    const detachIntent = this.#intent.attach(element);

    this.hover.anchor = element;
    on(element, "pointerenter", this.hover.enter, options);
    on(element, "pointerleave", this.hover.leave, options);
    on(element, "focus", this.hover.focus, options);
    on(element, "blur", this.hover.blur, options);
    on(element, "click", this.hover.dismiss, options);

    return () => {
      controller.abort();
      detachIntent();
      if (this.hover.anchor === element) this.hover.anchor = null;
    };
  };
}
