export class BoundedMap<Key, Value> {
  readonly #entries = new Map<Key, Value>();
  readonly #capacity: number;

  constructor(capacity: number) {
    this.#capacity = capacity;
  }

  get(key: Key) {
    return this.#entries.get(key);
  }

  set(key: Key, value: Value) {
    this.#entries.delete(key);
    this.#entries.set(key, value);

    if (this.#entries.size <= this.#capacity) return;

    const oldest = this.#entries.keys().next();

    if (!oldest.done) this.#entries.delete(oldest.value);
  }
}
