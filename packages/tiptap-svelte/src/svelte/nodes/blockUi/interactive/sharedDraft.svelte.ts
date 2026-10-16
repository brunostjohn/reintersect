interface Draft<Value> {
  readonly revision: number;
  readonly value: Value;
}

export class SharedDraft<Value> {
  readonly #revision: () => number | undefined;
  #draft = $state<Draft<Value>>();

  constructor(revision: () => number | undefined) {
    this.#revision = revision;
  }

  get current() {
    const draft = this.#draft;

    return draft?.revision === this.#revision() ? draft?.value : undefined;
  }

  set(value: Value) {
    const revision = this.#revision();

    this.#draft = revision === undefined ? undefined : { revision, value };
  }

  clear() {
    this.#draft = undefined;
  }
}
