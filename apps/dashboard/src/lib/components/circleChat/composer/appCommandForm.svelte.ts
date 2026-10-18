import type {
  IntegrationCommandOption,
  IntegrationCommandPick,
  IntegrationCommandValue,
} from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import { AppCommandRejectedException } from "@reintersect/zero/effect/errors";
import { Array, Match, Option, Predicate, Record, Schema } from "effect";

export interface CommandSlotValue {
  readonly label: string;
  readonly value: IntegrationCommandValue;
}

export interface CommandProblem {
  readonly option: string;
  readonly message: string;
}

export interface CommandRejection {
  readonly message: string;
  readonly option?: string;
}

type CommandValues = Readonly<Record<string, IntegrationCommandValue>>;

const WHOLE_NUMBER = /^-?\d+$/u;

export const isTypedOption = ({ type }: IntegrationCommandOption) =>
  type === "string" || type === "integer" || type === "number";

const typedValue = (option: IntegrationCommandOption, text: string) =>
  Option.flatMap(
    Option.liftPredicate(text.trim(), (trimmed) => trimmed !== ""),
    (trimmed) =>
      Match.value(option.type).pipe(
        Match.when("integer", () =>
          Option.map(
            Option.liftPredicate(trimmed, (value) => WHOLE_NUMBER.test(value)),
            Number,
          ),
        ),
        Match.when("number", () => Option.liftPredicate(Number(trimmed), Number.isFinite)),
        Match.orElse((): Option.Option<IntegrationCommandValue> => Option.some(trimmed)),
      ),
  );

const choiceLabel = (option: IntegrationCommandOption, value: string) =>
  Option.getOrElse(
    Option.map(
      Array.findFirst(option.choices ?? [], (choice) => choice.value === value),
      ({ label }) => label,
    ),
    () => value,
  );

const labelOf = (option: IntegrationCommandOption, value: IntegrationCommandValue) => {
  if (Predicate.isRecord(value)) return value.kind === "appObject" ? value.title : value.name;
  if (Predicate.isBoolean(value)) {
    return value ? m.app_commands_boolean_yes() : m.app_commands_boolean_no();
  }

  return option.type === "choice" ? choiceLabel(option, String(value)) : String(value);
};

const problemMessage = (option: IntegrationCommandOption) =>
  Match.value(option.type).pipe(
    Match.when("integer", () => m.app_commands_run_needs_whole_number({ option: option.name })),
    Match.when("number", () => m.app_commands_run_needs_number({ option: option.name })),
    Match.orElse(() => m.app_commands_run_needs({ option: option.name })),
  );

const isRejection = Schema.is(
  Schema.Struct({
    type: Schema.Literal("app"),
    details: Schema.encodedSchema(AppCommandRejectedException),
  }),
);

interface CommandRejectionOptions {
  readonly error: unknown;
  readonly app: string;
  readonly command: string;
}

export const commandRejection = ({
  error,
  app,
  command,
}: CommandRejectionOptions): CommandRejection => {
  if (!isRejection(error)) return { message: m.app_commands_run_failed({ command }) };

  const { reason, option } = error.details;
  const message = Match.value(reason).pipe(
    Match.when("unavailable", () => m.app_commands_rejected_unavailable({ app })),
    Match.when("missing", () =>
      option === undefined
        ? m.app_commands_rejected_missing_any({ app })
        : m.app_commands_rejected_missing({ app, option }),
    ),
    Match.when("invalid", () =>
      option === undefined
        ? m.app_commands_rejected_invalid_any({ app })
        : m.app_commands_rejected_invalid({ app, option }),
    ),
    Match.exhaustive,
  );

  return { message, option };
};

export class AppCommandForm {
  readonly pick: IntegrationCommandPick;
  readonly #required: ReadonlyArray<IntegrationCommandOption>;
  readonly #optional: ReadonlyArray<IntegrationCommandOption>;
  #texts = $state<Readonly<Record<string, string>>>({});
  #picked = $state<Readonly<Record<string, CommandSlotValue>>>({});
  #added = $state<ReadonlyArray<string>>([]);
  #rejection = $state<CommandRejection | null>(null);
  readonly #visible = $derived.by(() => [
    ...this.#required,
    ...Array.filterMap(this.#added, (name) =>
      Array.findFirst(this.#optional, (option) => option.name === name),
    ),
  ]);
  readonly #hidden = $derived.by(() =>
    Array.filter(this.#optional, ({ name }) => !Array.contains(this.#added, name)),
  );
  readonly #values = $derived(
    Record.fromEntries(
      Array.filterMap(this.#visible, (option) =>
        Option.map(this.#valueOf(option), (value) => [option.name, value] as const),
      ),
    ),
  );
  readonly #problem = $derived(
    Option.getOrUndefined(
      Array.findFirst(this.#visible, (option) =>
        Option.liftPredicate(
          { option: option.name, message: problemMessage(option) },
          () =>
            !Record.has(this.#values, option.name) &&
            (option.required || this.textOf(option.name).trim() !== ""),
        ),
      ),
    ),
  );

  constructor(pick: IntegrationCommandPick, initial: CommandValues = {}) {
    const [optional, required] = Array.partition(pick.command.options, (option) => option.required);
    const restored = Array.filterMap(pick.command.options, (option) =>
      Option.map(Record.get(initial, option.name), (value) => ({
        option,
        slot: { label: labelOf(option, value), value },
      })),
    );

    this.pick = pick;
    this.#required = required;
    this.#optional = optional;
    this.#texts = Record.fromEntries(
      Array.map(restored, ({ option, slot }) => [option.name, slot.label] as const),
    );
    this.#picked = Record.fromEntries(
      Array.map(restored, ({ option, slot }) => [option.name, slot] as const),
    );
    this.#added = Array.map(
      Array.filter(optional, ({ name }) => Record.has(initial, name)),
      ({ name }) => name,
    );
  }

  get visible() {
    return this.#visible;
  }

  get hidden() {
    return this.#hidden;
  }

  get values() {
    return this.#values;
  }

  get problem(): CommandProblem | undefined {
    return this.#problem;
  }

  get rejection() {
    return this.#rejection;
  }

  textOf = (name: string) => this.#texts[name] ?? "";

  acceptedLabel = (name: string) =>
    Option.getOrUndefined(Option.map(this.#accepted(name), ({ label }) => label));

  setText = (name: string, text: string) => {
    this.#texts = { ...this.#texts, [name]: text };
    this.#rejection = null;
  };

  accept = (name: string, slot: CommandSlotValue) => {
    this.#picked = { ...this.#picked, [name]: slot };
    this.setText(name, slot.label);
  };

  add = (name: string) => {
    if (!Array.some(this.#hidden, (option) => option.name === name)) return;

    this.#added = [...this.#added, name];
  };

  remove = (name: string) => {
    this.#added = Array.filter(this.#added, (added) => added !== name);
    this.#texts = Record.remove(this.#texts, name);
    this.#picked = Record.remove(this.#picked, name);
    this.#rejection = null;
  };

  reject = (rejection: CommandRejection) => {
    this.#rejection = rejection;
  };

  #accepted(name: string) {
    return Option.filter(
      Record.get(this.#picked, name),
      ({ label }) => label === this.textOf(name),
    );
  }

  #valueOf(option: IntegrationCommandOption) {
    if (isTypedOption(option)) return typedValue(option, this.textOf(option.name));

    return Option.map(this.#accepted(option.name), ({ value }) => value);
  }
}
