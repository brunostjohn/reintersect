class UseReducerStore<S, I, A> {
  #state: S;
  #reducer: (state: S, action: A) => S;

  constructor(reducer: (state: S, action: A) => S, initialArg: I | S, init?: (i: I) => S) {
    this.#reducer = reducer;
    this.#state = $state(init ? init(initialArg as I) : (initialArg as S));
  }

  get current() {
    return this.#state;
  }

  dispatch(action: A) {
    console.log("dispatch", action);
    this.#state = this.#reducer(this.#state, action);
  }
}

export const useReducer = <S, I, A>(
  reducer: (state: S, action: A) => S,
  initialArg: I,
  init?: (i: I) => S,
) => new UseReducerStore<S, I, A>(reducer, initialArg, init);

export type UseReducer<S, I, A> = ReturnType<typeof useReducer<S, I, A>>;
