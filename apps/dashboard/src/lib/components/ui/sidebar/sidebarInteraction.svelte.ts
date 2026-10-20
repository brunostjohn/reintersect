export class SidebarInteraction {
  #hovered = $state(false);
  #focused = $state(false);

  readonly attach = (node: HTMLElement) => {
    const focus = () => {
      const { activeElement } = node.ownerDocument;
      this.#focused =
        activeElement !== null &&
        node.contains(activeElement) &&
        activeElement.matches(":focus-visible");
      if (this.#focused) observer.observe(node, { childList: true, subtree: true });
      else observer.disconnect();
    };
    const observer = new MutationObserver(focus);
    const enter = () => {
      this.#hovered = true;
    };
    const leave = () => {
      this.#hovered = false;
    };
    const blur = () => {
      this.#focused = false;
      observer.disconnect();
    };

    node.addEventListener("pointerenter", enter);
    node.addEventListener("pointerleave", leave);
    node.addEventListener("focusin", focus);
    node.addEventListener("focusout", blur);

    return () => {
      observer.disconnect();
      node.removeEventListener("pointerenter", enter);
      node.removeEventListener("pointerleave", leave);
      node.removeEventListener("focusin", focus);
      node.removeEventListener("focusout", blur);
      this.#hovered = false;
      this.#focused = false;
    };
  };

  get paused() {
    return this.#hovered || this.#focused;
  }
}
