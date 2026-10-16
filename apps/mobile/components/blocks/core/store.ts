import type {
  IntegrationBlockInputValue,
  IntegrationBlockInputValues,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { BlockStore } from "./types";
import { Option, Predicate, pipe, Record, Schema } from "effect";

const isChoiceList = Schema.is(Schema.Array(Schema.String));

const isOption = (value: unknown): value is string | null =>
  Predicate.isString(value) || Predicate.isNull(value);

export class IntegrationBlockStore implements BlockStore {
  readonly #scope: string;
  readonly #values = new Map<string, IntegrationBlockInputValue>();
  readonly #errors = new Map<string, string>();
  readonly #tabs = new Map<string, string>();
  readonly #listeners = new Set<() => void>();
  #snapshot: BlockStore;

  constructor(scope: string) {
    this.#scope = scope;
    this.#snapshot = this.#view();
  }

  get scope() {
    return this.#scope;
  }

  readonly subscribe = (listener: () => void) => {
    this.#listeners.add(listener);

    return () => {
      this.#listeners.delete(listener);
    };
  };

  readonly snapshot = () => this.#snapshot;

  #changed() {
    this.#snapshot = this.#view();
    for (const listener of this.#listeners) listener();
  }

  #view(): BlockStore {
    return {
      scope: this.#scope,
      value: (name) => this.value(name),
      valueOr: (name, fallback) => this.valueOr(name, fallback),
      text: (name) => this.text(name),
      flag: (name) => this.flag(name),
      choices: (name) => this.choices(name),
      option: (name) => this.option(name),
      has: (name) => this.has(name),
      set: (name, value) => this.set(name, value),
      reset: (names) => this.reset(names),
      error: (name) => this.error(name),
      setErrors: (errors) => this.setErrors(errors),
      clearErrors: (names) => this.clearErrors(names),
      collect: (defaults) => this.collect(defaults),
      tab: (key) => this.tab(key),
      selectTab: (key, value) => this.selectTab(key, value),
    };
  }

  value(name: string) {
    return this.#values.get(name);
  }

  valueOr(name: string, fallback: IntegrationBlockInputValue) {
    const value = this.#values.get(name);

    return value === undefined ? fallback : value;
  }

  text(name: string) {
    return pipe(
      this.#values.get(name),
      Option.liftPredicate(Predicate.isString),
      Option.getOrUndefined,
    );
  }

  flag(name: string) {
    return pipe(
      this.#values.get(name),
      Option.liftPredicate(Predicate.isBoolean),
      Option.getOrUndefined,
    );
  }

  choices(name: string) {
    return pipe(this.#values.get(name), Option.liftPredicate(isChoiceList), Option.getOrUndefined);
  }

  option(name: string) {
    return pipe(this.#values.get(name), Option.liftPredicate(isOption), Option.getOrUndefined);
  }

  has(name: string) {
    return this.#values.has(name);
  }

  set(name: string, value: IntegrationBlockInputValue) {
    this.#values.set(name, value);
    this.#errors.delete(name);
    this.#changed();
  }

  reset(names: ReadonlyArray<string>) {
    for (const name of names) {
      this.#values.delete(name);
      this.#errors.delete(name);
    }
    this.#changed();
  }

  error(name: string) {
    return this.#errors.get(name);
  }

  setErrors(errors: { readonly [name: string]: string }) {
    for (const [name, message] of Record.toEntries(errors)) this.#errors.set(name, message);
    this.#changed();
  }

  clearErrors(names: ReadonlyArray<string>) {
    for (const name of names) this.#errors.delete(name);
    this.#changed();
  }

  collect(defaults: IntegrationBlockInputValues) {
    return Record.map(defaults, (fallback, name) => this.valueOr(name, fallback));
  }

  tab(key: string) {
    return this.#tabs.get(key);
  }

  selectTab(key: string, value: string) {
    this.#tabs.set(key, value);
    this.#changed();
  }
}
