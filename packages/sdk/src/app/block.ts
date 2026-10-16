import type { CheckActions } from "./actionChecks";
import type { AnyActionDef, ChoiceInput, InputsRecord } from "./actionTypes";
import type { ActionField, BlockDef, BlockPresentation } from "./blockTypes";
import type { Scope } from "./catalogTypes";
import type { CheckEnv, ConfigNeed, ConfigOf, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { CheckSchema, CheckStateSchema, InputOf, OutputOf } from "./schemaTypes";
import type { BlockSpec, BlockViewSpec } from "./specTypes";
import { Array, Predicate, Record } from "effect";
import { BLOCK_ELEMENT, catalogElement } from "#components/element";
import { assertName, assertUnique } from "./names";
import { envSpecOf } from "./needs";
import { optionalSchema, requireSchema } from "./schemaRuntime";

export interface DefineBlockOptions<Type, PropsSchema, StateSchema, I, A, Sec, Sc, E, ConfigSchema>
  extends BlockPresentation {
  readonly type: Type;
  readonly props: CheckSchema<PropsSchema>;
  readonly state: CheckStateSchema<StateSchema>;
  readonly initialState: NoInfer<OutputOf<StateSchema>>;
  readonly inputs?: I;
  readonly actions?: A & CheckActions<A, OutputOf<StateSchema>, I>;
  readonly sections?: ReadonlyArray<Sec>;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
}

interface RuntimeBlockOptions extends BlockPresentation {
  readonly type: string;
  readonly props: unknown;
  readonly state: unknown;
  readonly initialState: unknown;
  readonly inputs?: Readonly<Record<string, ChoiceInput<string>>>;
  readonly actions?: Readonly<Record<string, AnyActionDef>>;
  readonly sections?: ReadonlyArray<string>;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: unknown;
  readonly config?: unknown;
}

const actionSpecs = (type: string, actions: Readonly<Record<string, AnyActionDef>>) => {
  const specs = Record.map(actions, (action, key) => {
    if (!Predicate.isRecord(action) || action["~kind"] !== "action") {
      throw new TypeError(`Block "${type}" actions.${key} must come from defineAction().`);
    }
    return action["~spec"];
  });

  assertUnique(
    `action name in block "${type}"`,
    Array.map(Record.values(specs), ({ name }) => name),
  );
  return specs;
};

const blockSpec = (options: RuntimeBlockOptions): BlockSpec => {
  const type = assertName("block type", options.type);
  const label = `Block "${type}"`;
  const sections = Array.map(options.sections ?? [], (name) => assertName("section name", name));

  assertUnique(`section name in block "${type}"`, sections);
  return {
    type,
    title: options.title ?? type,
    description: options.description,
    icon: options.icon,
    insertable: options.insertable ?? false,
    reopenable: options.reopenable ?? false,
    staleAfter: options.staleAfter,
    props: requireSchema(options.props, `${label} props`),
    state: requireSchema(options.state, `${label} state`),
    initialState: options.initialState,
    inputs: Record.map(options.inputs ?? {}, (value, key) => {
      assertName("input name", key);
      return value;
    }),
    sections,
    actions: actionSpecs(type, options.actions ?? {}),
    scopes: options.scopes ?? [],
    env: envSpecOf(options.env, label),
    config: optionalSchema(options.config, `${label} config`),
    view: undefined,
  };
};

export const makeBlockDef = (spec: BlockSpec): object =>
  Object.freeze(
    Object.assign((props: unknown) => catalogElement(BLOCK_ELEMENT, { props, type: spec.type }), {
      "~kind": "block" as const,
      type: spec.type,
      "~id": `block:${spec.type}`,
      "~rendered": spec.view !== undefined,
      "~spec": spec,
      render: (render: BlockViewSpec["render"]) => makeBlockDef({ ...spec, view: { render } }),
      insert: (props: unknown, options: { readonly state?: unknown } = {}) =>
        Object.freeze({
          "~reintersect/blockInsert": { props, state: options.state, type: spec.type },
        }),
    }),
  );

export function defineBlock<
  const Type extends string,
  PropsSchema,
  StateSchema,
  const I extends InputsRecord = NoEnv,
  const A extends Readonly<Record<string, AnyActionDef>> = NoEnv,
  const Sec extends string = never,
  const Sc extends Scope = never,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  options: DefineBlockOptions<Type, PropsSchema, StateSchema, I, A, Sec, Sc, E, ConfigSchema>,
): BlockDef<
  Type,
  InputOf<PropsSchema>,
  OutputOf<PropsSchema>,
  OutputOf<StateSchema>,
  I,
  A,
  Sec,
  Sc | ActionField<A, "~scopes">,
  false,
  ActionField<A, "~services">,
  EnvOf<E>,
  ConfigOf<ConfigSchema>,
  EnvOf<E> | ActionField<A, "~env">,
  ConfigNeed<ConfigSchema> | ActionField<A, "~config">
>;
export function defineBlock(options: RuntimeBlockOptions): object {
  return makeBlockDef(blockSpec(options));
}
