import type {
  ReintersectChild,
  ReintersectComponentResult,
  ReintersectElement,
} from "@reintersect/jsx";
import type { AnyActionDef, ChoiceInput, InputsRecord } from "#app/actionTypes";
import type { AnyBlockDef } from "#app/blockBase";
import type { ActionField, BlockPresentation } from "#app/blockTypes";
import type { Scope } from "#app/catalogTypes";
import type { NoEnv } from "#app/needsTypes";
import type { BlockSpec, BlockViewSpec, RuntimeRenderContext } from "#app/specTypes";
import type { DefineEffectBlockOptions, EffectBlockDef } from "./blockTypes";
import type { EffectGenerator } from "./handler";
import type {
  ConfigSchemaOption,
  EffectConfigNeed,
  EffectConfigOf,
  EffectEnvOf,
  EffectEnvRecord,
} from "./types";
import { jsx } from "@reintersect/jsx/jsx-runtime";
import { Array, Effect, Either, identity, type Schema } from "effect";
import { defineBlock as defineStandardBlock, makeBlockDef } from "#app/block";
import { isGenerator, redactSecrets } from "./handler";
import { effectEnvSpec } from "./needs";
import { decodingSchema, normalizingSchema, optionalDecodingSchema } from "./schema";
import { decode, EFFECT_STATE_KEY, encode } from "./state";

interface RuntimeEffectBlockOptions extends BlockPresentation {
  readonly type: string;
  readonly props: Schema.Schema.AnyNoContext;
  readonly state: Schema.Schema.AnyNoContext;
  readonly initialState: unknown;
  readonly inputs?: Readonly<Record<string, ChoiceInput<string>>>;
  readonly actions?: Readonly<Record<string, AnyActionDef>>;
  readonly sections?: ReadonlyArray<string>;
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: EffectEnvRecord;
  readonly config?: Schema.Schema.AnyNoContext;
}

interface RuntimeBlockDef extends AnyBlockDef {
  (props: unknown): ReintersectElement;
  readonly insert: (props: unknown, options?: { readonly state?: unknown }) => unknown;
}

type RuntimeView = {
  render(
    props: unknown,
    context: RuntimeRenderContext,
  ): ReintersectComponentResult | Generator<unknown, ReintersectChild, never>;
}["render"];

type StandardDefineBlock = (options: object) => RuntimeBlockDef;

const encodeState = (type: string, state: Schema.Schema.AnyNoContext, value: unknown) =>
  Either.getOrThrowWith(
    encode(state, value),
    ({ issues }) =>
      new TypeError(`Block "${type}" state does not match its schema: ${Array.join(issues, "\n")}`),
  );

const viewResult = (result: ReturnType<RuntimeView>): ReintersectComponentResult =>
  isGenerator(result)
    ? (Effect.gen(() => result as EffectGenerator<ReintersectChild>) as Effect.Effect<
        ReintersectChild,
        unknown
      >)
    : result;

const effectView = (
  type: string,
  state: Schema.Schema.AnyNoContext,
  view: RuntimeView,
): BlockViewSpec => ({
  render: (props, context) =>
    jsx(
      {
        [type]: () =>
          viewResult(
            view(props, {
              ...context,
              state: Either.getOrThrowWith(decode(state, context.state), identity),
              env: redactSecrets(context.env),
            }),
          ),
      }[type],
      {},
    ),
});

const effectBlockDef = (base: RuntimeBlockDef, state: Schema.Schema.AnyNoContext): object => {
  const spec: BlockSpec = base["~spec"];

  return Object.freeze(
    Object.assign((props: unknown) => base(props), base, {
      "~family": "effect",
      [EFFECT_STATE_KEY]: state,
      render: (view: RuntimeView) =>
        effectBlockDef(
          makeBlockDef({ ...spec, view: effectView(spec.type, state, view) }) as RuntimeBlockDef,
          state,
        ),
      insert: (props: unknown, options: { readonly state?: unknown } = {}) =>
        base.insert(
          props,
          options.state === undefined
            ? {}
            : { state: encodeState(spec.type, state, options.state) },
        ),
    }),
  );
};

export function defineBlock<
  const Type extends string,
  PropsA,
  PropsI,
  StateA,
  StateI,
  const I extends InputsRecord = NoEnv,
  const A extends Readonly<Record<string, AnyActionDef>> = NoEnv,
  const Sec extends string = never,
  const Sc extends Scope = never,
  const E extends EffectEnvRecord = NoEnv,
  ConfigSchema extends ConfigSchemaOption = undefined,
>(
  options: DefineEffectBlockOptions<
    Type,
    PropsA,
    PropsI,
    StateA,
    StateI,
    I,
    A,
    Sec,
    Sc,
    E,
    ConfigSchema
  >,
): EffectBlockDef<
  Type,
  PropsI,
  PropsA,
  StateA,
  I,
  A,
  Sec,
  Sc | ActionField<A, "~scopes">,
  false,
  ActionField<A, "~services">,
  EffectEnvOf<E>,
  EffectConfigOf<ConfigSchema>,
  EffectEnvOf<E> | ActionField<A, "~env">,
  EffectConfigNeed<ConfigSchema> | ActionField<A, "~config">
>;
export function defineBlock(options: RuntimeEffectBlockOptions): object {
  const define = defineStandardBlock as StandardDefineBlock;
  const label = `Block "${options.type}"`;

  return effectBlockDef(
    define({
      ...options,
      props: decodingSchema(options.props),
      state: normalizingSchema(options.state),
      initialState: encodeState(options.type, options.state, options.initialState),
      env: effectEnvSpec(options.env, label),
      config: optionalDecodingSchema(options.config),
    }),
    options.state,
  );
}
