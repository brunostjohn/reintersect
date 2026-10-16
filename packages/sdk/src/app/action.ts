import type {
  ActionContext,
  ActionDef,
  ActionInvocation,
  ActionResult,
  ChoiceInput,
  InputsRecord,
} from "./actionTypes";
import type { Scope } from "./catalogTypes";
import type { CheckEnv, ConfigNeed, ConfigOf, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { CheckSchema, CheckStateSchema, InputOf, OutputOf } from "./schemaTypes";
import type { ActionSpec } from "./specTypes";
import { Array, Predicate, Record } from "effect";
import { assertName, assertUnique } from "./names";
import { envSpecOf } from "./needs";
import { optionalSchema, propertyNames } from "./schemaRuntime";

export interface ChoiceOptions {
  readonly multiple?: boolean;
  readonly anonymous?: boolean;
}

export const choice = <const V extends string>(
  values: readonly [V, ...ReadonlyArray<V>],
  options: ChoiceOptions = {},
): ChoiceInput<V> => {
  Array.forEach(values, (value) => assertName("choice value", value));
  assertUnique("choice value", values);
  if (values.length > 20) throw new TypeError("A choice has at most 20 values.");
  return Object.freeze({
    kind: "choice",
    options: values,
    multiple: options.multiple ?? false,
    anonymous: options.anonymous ?? false,
  });
};

export interface DefineActionOptions<
  ArgsSchema,
  InputSchema,
  SliceSchema,
  D,
  Inp,
  Sc,
  E,
  ConfigSchema,
> {
  readonly args?: CheckSchema<ArgsSchema>;
  readonly input?: CheckSchema<InputSchema>;
  readonly state?: CheckStateSchema<SliceSchema>;
  readonly inputs?: Inp;
  readonly destructive?: D;
  readonly readOnly?: boolean;
  readonly idempotent?: boolean;
  readonly agent?: boolean;
  readonly description?: string;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
}

interface RuntimeActionOptions {
  readonly args?: unknown;
  readonly input?: unknown;
  readonly state?: unknown;
  readonly inputs?: Readonly<Record<string, ChoiceInput<string>>>;
  readonly destructive?: boolean;
  readonly readOnly?: boolean;
  readonly idempotent?: boolean;
  readonly agent?: boolean;
  readonly description?: string;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: unknown;
  readonly config?: unknown;
}

type RuntimeActionHandler = (context: never) => unknown;

const invocation = (name: string, args: unknown): ActionInvocation<string, boolean> =>
  Object.freeze({ "~reintersect/invocation": { name, args } });

const actionSpec = (
  name: string,
  options: RuntimeActionOptions,
  handler: RuntimeActionHandler,
): ActionSpec => {
  const label = `Action "${name}"`;
  const input = optionalSchema(options.input, `${label} input`);

  return {
    name: assertName("action name", name),
    description: options.description,
    args: optionalSchema(options.args, `${label} args`),
    input,
    state: optionalSchema(options.state, `${label} state`),
    inputs: Record.map(options.inputs ?? {}, (value, key) => {
      assertName("input name", key);
      return value;
    }),
    inputFields: input === undefined ? [] : propertyNames(input, `${label} input`),
    destructive: options.destructive ?? false,
    readOnly: options.readOnly ?? false,
    idempotent: options.idempotent ?? false,
    agent: options.agent ?? true,
    scopes: options.scopes ?? [],
    env: envSpecOf(options.env, label),
    config: optionalSchema(options.config, `${label} config`),
    handle: handler,
  };
};

export function defineAction<
  const Name extends string,
  ArgsSchema = undefined,
  InputSchema = undefined,
  SliceSchema = undefined,
  const D extends boolean = false,
  const Inp extends InputsRecord = NoEnv,
  const Sc extends Scope = never,
  const R extends ActionResult<OutputOf<SliceSchema>> = void,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  name: Name,
  options: DefineActionOptions<ArgsSchema, InputSchema, SliceSchema, D, Inp, Sc, E, ConfigSchema>,
  handler: (
    context: ActionContext<
      OutputOf<ArgsSchema>,
      OutputOf<InputSchema>,
      OutputOf<SliceSchema>,
      Inp,
      Sc,
      EnvOf<E>,
      ConfigOf<ConfigSchema>
    >,
  ) => R | Promise<R>,
): ActionDef<
  Name,
  InputOf<ArgsSchema>,
  InputOf<InputSchema>,
  D,
  OutputOf<SliceSchema>,
  Inp,
  Sc,
  EnvOf<E>,
  ConfigNeed<ConfigSchema>
>;
export function defineAction(
  name: string,
  options: RuntimeActionOptions,
  handler: RuntimeActionHandler,
): object {
  if (!Predicate.isFunction(handler)) throw new TypeError(`Action "${name}" needs a handler.`);

  const spec = actionSpec(name, options, handler);

  return Object.freeze({
    "~kind": "action",
    name: spec.name,
    destructive: spec.destructive,
    "~spec": spec,
    with: (args?: unknown) => invocation(spec.name, args),
  });
}
