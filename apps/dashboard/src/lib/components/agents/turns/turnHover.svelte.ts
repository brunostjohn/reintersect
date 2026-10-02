const isKeyboardFocus = (target: EventTarget | null) =>
  target instanceof Element && target.matches(":focus-visible");

class TurnPresence {
  #messageId = $state<string>();
  #releaseFrame: number | undefined;

  get messageId() {
    return this.#messageId;
  }

  hold(messageId: string) {
    this.#cancelRelease();
    this.#messageId = messageId;
  }

  release(messageId: string) {
    this.#cancelRelease();
    this.#releaseFrame = requestAnimationFrame(() => {
      this.#releaseFrame = undefined;

      if (this.#messageId === messageId) this.#messageId = undefined;
    });
  }

  dispose() {
    this.#cancelRelease();
  }

  #cancelRelease() {
    if (this.#releaseFrame === undefined) return;

    cancelAnimationFrame(this.#releaseFrame);
    this.#releaseFrame = undefined;
  }
}

export class TurnHover {
  readonly #pointer = new TurnPresence();
  readonly #focus = new TurnPresence();

  revealed(messageId: string) {
    return this.#pointer.messageId === messageId || this.#focus.messageId === messageId;
  }

  enter = (messageId: string) => this.#pointer.hold(messageId);

  leave = (messageId: string) => this.#pointer.release(messageId);

  focus = (messageId: string, target: EventTarget | null) => {
    if (isKeyboardFocus(target)) this.#focus.hold(messageId);
  };

  blur = (messageId: string) => this.#focus.release(messageId);

  dispose() {
    this.#pointer.dispose();
    this.#focus.dispose();
  }
}
