interface SidebarCarryOptions<T> {
  readonly rows: () => ReadonlyArray<T>;
  readonly pool: () => ReadonlyArray<T>;
  readonly currentId: () => string | undefined;
  readonly key: (row: T) => string;
}

export class SidebarCarry<T> {
  #carriedId = $state<string>();
  readonly #options: SidebarCarryOptions<T>;
  readonly #nextId = $derived.by(() => {
    const { currentId, rows, pool, key } = this.#options;
    const id = currentId();

    if (id && pool().some((row) => key(row) === id) && !rows().some((row) => key(row) === id))
      return id;

    return pool().some((row) => key(row) === this.#carriedId) ? this.#carriedId : undefined;
  });
  readonly #rows = $derived.by(() => {
    const { rows, pool, key } = this.#options;
    const listed = rows();
    const carried = pool().find((row) => key(row) === this.#nextId);

    return carried && !listed.some((row) => key(row) === this.#nextId)
      ? [carried, ...listed]
      : listed;
  });

  constructor(options: SidebarCarryOptions<T>) {
    this.#options = options;

    $effect(() => {
      if (this.#nextId !== this.#carriedId) this.#carriedId = this.#nextId;
    });
  }

  get rows() {
    return this.#rows;
  }
}
