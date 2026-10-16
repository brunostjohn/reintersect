import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { ActionSpec, BlockSpec, RuntimeRenderContext } from "./specTypes";
import { renderReintersectTree } from "@reintersect/jsx/internal";
import { jsx } from "@reintersect/jsx/jsx-runtime";
import { Array, Effect, Option, pipe, Record, Schema } from "effect";
import { makeActionTable } from "#components/actionTable";
import { makeBlockCompiler } from "#components/compiler";
import { ACTION_REF_KEY, INPUT_KEY, SECTION_KEY } from "#components/handles";
import { BLOCK_CATALOG_VERSION } from "#components/vocabulary";
import { ReintersectAppViewInvalidError } from "./errors";

export interface RenderBlockOptions {
  readonly block: BlockSpec;
  readonly props: unknown;
  readonly state: unknown;
  readonly env: unknown;
  readonly config: unknown;
  readonly family?: ReintersectRenderFamily;
}

const RootNodeSchema = Schema.Struct({
  type: Schema.Literal("uiBlock"),
  attrs: Schema.Struct({ summary: Schema.String }),
  content: Schema.optionalWith(Schema.Array(Schema.Unknown), { default: () => [] }),
});

const actionRef = (spec: ActionSpec, args: unknown) => ({
  [ACTION_REF_KEY]: {
    name: spec.name,
    args,
    destructive: spec.destructive,
    fields: spec.inputFields,
  },
});

const boundAction = (spec: ActionSpec) =>
  spec.args === undefined
    ? actionRef(spec, undefined)
    : {
        "~reintersect.needsArgs": `Action "${spec.name}" takes args: bind it with .with({ ... })`,
        with: (args: unknown) => actionRef(spec, args),
      };

const renderContext = ({
  block,
  config,
  env,
  state,
}: RenderBlockOptions): RuntimeRenderContext => ({
  state,
  env,
  config,
  actions: Record.map(block.actions, boundAction),
  sections: Record.fromEntries(
    Array.map(block.sections, (name) => [name, { [SECTION_KEY]: name }] as const),
  ),
  inputs: Record.map(block.inputs, (input, name) => ({
    [INPUT_KEY]: {
      name,
      values: input.options,
      multiple: input.multiple,
      anonymous: input.anonymous,
    },
  })),
});

const viewInvalid = (block: BlockSpec, message: string) =>
  new ReintersectAppViewInvalidError({ message, blockType: block.type });

export const renderBlockTree = Effect.fn("ReintersectApp.renderBlock")(function* (
  options: RenderBlockOptions,
) {
  const { block } = options;
  const view = yield* Option.match(Option.fromNullable(block.view), {
    onNone: () => Effect.fail(viewInvalid(block, `Block "${block.type}" has no view.`)),
    onSome: Effect.succeed,
  });
  const table = yield* makeActionTable;

  const context = renderContext(options);
  const viewComponent = { [block.type]: () => view.render(options.props, context) }[block.type];
  const nodes = yield* renderReintersectTree(jsx(viewComponent, {}), {
    catalog: makeBlockCompiler(table),
    family: options.family ?? "async",
  });
  const root = yield* pipe(
    Array.match(nodes, {
      onEmpty: () => Option.none(),
      onNonEmpty: ([first, ...rest]) =>
        Array.isEmptyArray(rest) ? Option.some(first.node) : Option.none(),
    }),
    Option.flatMap(Schema.decodeUnknownOption(RootNodeSchema)),
    Option.match({
      onNone: () =>
        Effect.fail(viewInvalid(block, `Block "${block.type}" must render exactly one <Block>.`)),
      onSome: Effect.succeed,
    }),
  );
  const calls = yield* table.calls;

  return {
    tree: {
      type: "uiBlock" as const,
      attrs: { catalog: BLOCK_CATALOG_VERSION, summary: root.attrs.summary },
      content: root.content,
    },
    actions: Record.fromEntries(
      Array.map(calls, ([ref, { args, name }]) =>
        args === undefined ? ([ref, { name }] as const) : ([ref, { name, args }] as const),
      ),
    ),
  };
});
