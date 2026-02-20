interface DerivedWithDtorStoreOptions<A> {
  get: () => A;
  cleanup: (obj: A) => void;
}

class DerivedWithDtorStore<A> {
  #current: A;

  constructor(options: DerivedWithDtorStoreOptions<A>) {
    this.#current = $state(options.get());

    $effect(() => {
      const obj = options.get();
      this.#current = obj;
      return () => options.cleanup(obj);
    });
  }

  get current() {
    return this.#current;
  }
}

export const useDerivedWithDtor = <A>(options: DerivedWithDtorStoreOptions<A>) =>
  new DerivedWithDtorStore(options);
