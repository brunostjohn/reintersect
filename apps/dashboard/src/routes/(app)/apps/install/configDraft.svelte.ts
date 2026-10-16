import type { PropsForm, PropsValues } from "$lib/components/editor/adapters/integrationPropsForm";
import type { ConfigIssue, ConfigObject } from "./types";
import { Array, Either, Option } from "effect";
import { tick } from "svelte";
import {
  initialPropsValues,
  propsFieldId,
  propsFromValues,
} from "$lib/components/editor/adapters/integrationPropsForm";
import {
  configFieldLines,
  configFieldsOf,
  configFormLine,
  configIssuesOf,
  configProblemsOf,
  INSTALL_CONFIG_ID_PREFIX,
} from "./installConfig";

interface ConfigDraftOptions {
  readonly form: () => PropsForm;
  readonly serverIssues: () => ReadonlyArray<ConfigIssue>;
  readonly appName: () => string;
}

interface ClearedIssues {
  readonly source: ReadonlyArray<ConfigIssue>;
  readonly keys: ReadonlyArray<string>;
}

const focusField = async (key: string) => {
  await tick();
  document.getElementById(propsFieldId(INSTALL_CONFIG_ID_PREFIX, key))?.focus();
};

export class ConfigDraftState {
  readonly #form: () => PropsForm;
  readonly #serverIssues: () => ReadonlyArray<ConfigIssue>;
  readonly #appName: () => string;
  #edits = $state<Record<string, string | boolean>>({});
  #localIssues = $state.raw<ReadonlyArray<ConfigIssue>>([]);
  #cleared = $state.raw<ClearedIssues>({ source: [], keys: [] });

  readonly #values: PropsValues = $derived({ ...initialPropsValues(this.form), ...this.#edits });
  readonly #issues = $derived.by(() =>
    Array.isNonEmptyReadonlyArray(this.#localIssues) ? this.#localIssues : this.#serverIssues(),
  );
  readonly #problems = $derived(
    configProblemsOf(
      this.form,
      Array.filter(
        this.#issues,
        ({ key }) =>
          this.#cleared.source !== this.#issues || !Array.contains(this.#cleared.keys, key),
      ),
    ),
  );
  readonly #fieldLines = $derived.by(() =>
    configFieldLines({
      form: this.form,
      problems: this.#problems.fields,
      appName: this.#appName(),
    }),
  );
  readonly #formLines = $derived(
    Array.dedupe(
      Array.map(this.#problems.form, (problem) => configFormLine(problem, this.#appName())),
    ),
  );

  constructor({ form, serverIssues, appName }: ConfigDraftOptions) {
    this.#form = form;
    this.#serverIssues = serverIssues;
    this.#appName = appName;

    $effect(() => {
      const [first] = this.#serverIssues();

      if (first !== undefined) void focusField(first.key);
    });
  }

  get form() {
    return this.#form();
  }

  get hasSettings() {
    return Array.isNonEmptyReadonlyArray(configFieldsOf(this.form));
  }

  get values() {
    return this.#values;
  }

  get fieldLines() {
    return this.#fieldLines;
  }

  get formLines() {
    return this.#formLines;
  }

  readonly set = (key: string, value: string | boolean) => {
    const keys = this.#cleared.source === this.#issues ? this.#cleared.keys : [];

    this.#edits[key] = value;
    this.#cleared = { source: this.#issues, keys: [...keys, key] };
  };

  readonly submit = () =>
    Either.match(propsFromValues(this.form, this.#values), {
      onLeft: (problems) => {
        const issues = configIssuesOf(problems);
        const [first] = issues;

        this.#localIssues = issues;
        if (first !== undefined) void focusField(first.key);

        return Option.none();
      },
      onRight: (config) => {
        this.#localIssues = [];

        return Option.some<ConfigObject>(config);
      },
    });
}
