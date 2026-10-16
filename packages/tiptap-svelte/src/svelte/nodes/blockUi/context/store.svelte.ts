import type { IntegrationBlockInputValue, IntegrationBlockInputValues } from "./types";
import { Option, Predicate, pipe, Record, Schema } from "effect";
import { SvelteMap } from "svelte/reactivity";

const isChoiceList = Schema.is(Schema.Array(Schema.String));

const isOption = (value: unknown): value is string | null =>
  Predicate.isString(value) || Predicate.isNull(value);

export class IntegrationBlockStore {
  readonly #scope: string;
  readonly #values = new SvelteMap<string, IntegrationBlockInputValue>();
  readonly #errors = new SvelteMap<string, string>();
  readonly #tabs = new SvelteMap<string, string>();

  constructor(scope: string) {
    this.#scope = scope;
  }

  get scope() {
    return this.#scope;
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
  }

  reset(names: ReadonlyArray<string>) {
    for (const name of names) {
      this.#values.delete(name);
      this.#errors.delete(name);
    }
  }

  error(name: string) {
    return this.#errors.get(name);
  }

  setErrors(errors: { readonly [name: string]: string }) {
    for (const [name, message] of Record.toEntries(errors)) this.#errors.set(name, message);
  }

  clearErrors(names: ReadonlyArray<string>) {
    for (const name of names) this.#errors.delete(name);
  }

  collect(defaults: IntegrationBlockInputValues) {
    return Record.map(defaults, (fallback, name) => this.valueOr(name, fallback));
  }

  tab(key: string) {
    return this.#tabs.get(key);
  }

  selectTab(key: string, value: string) {
    this.#tabs.set(key, value);
  }
}
