import {
  type ParserBuilder,
  parseAsBoolean,
  type UseQueryStatesReturn,
  useQueryStates,
} from "nuqs-svelte";

class MultiToggleState<const Names extends readonly string[]> {
  #queryStates: UseQueryStatesReturn<{
    [key in Names[number]]: Omit<ParserBuilder<boolean>, "parseServerSide"> & {
      readonly defaultValue: boolean;
      parseServerSide(value: string | string[] | undefined): boolean;
    };
  }>;
  #toggles: Names;
  #defaultToggle: Names[number];

  constructor(defaultToggle: Names[number], toggles: Names) {
    this.#toggles = toggles;
    this.#defaultToggle = defaultToggle;
    this.#queryStates = useQueryStates(
      Object.fromEntries(
        toggles.map((toggleName) => [
          toggleName,
          parseAsBoolean.withDefault(toggleName === defaultToggle),
        ]),
      ) as {
        [key in Names[number]]: Omit<ParserBuilder<boolean>, "parseServerSide"> & {
          readonly defaultValue: boolean;
          parseServerSide(value: string | string[] | undefined): boolean;
        };
      },
      {
        throttleMs: 1000,
      },
    );
  }

  get(toggle: Names[number]) {
    return this.#queryStates[toggle]?.current as boolean;
  }

  set(toggle: Names[number], value: boolean) {
    if (toggle === this.#defaultToggle && this.#queryStates[toggle].current && !value) {
      return;
    }

    if (value) {
      this.#queryStates.set(
        // @ts-expect-error shut the fuck up
        Object.fromEntries(this.#toggles.map((toggleName) => [toggleName, toggleName === toggle])),
      );
      return;
    }

    if (this.#queryStates[toggle].current && !value) {
      this.#queryStates.set(
        // @ts-expect-error shut the fuck up
        Object.fromEntries(
          this.#toggles.map((toggleName) => [toggleName, toggleName === this.#defaultToggle]),
        ),
      );
    }
  }
}

export const useQueryMultiToggleState = <const Names extends readonly string[]>(
  defaultToggle: Names[number],
  toggles: Names,
) => new MultiToggleState(defaultToggle, toggles);

export type { MultiToggleState };
