import type {
  IntegrationBlockInputKind,
  IntegrationBlockManifestInput,
  IntegrationBlockTreeNode,
} from "@reintersect/effect/services";
import { Array, Data, Equal, Match, Option, Order, Schema } from "effect";

const ScopeSchema = Schema.Literal("viewer", "shared");

const ChoiceGroupSchema = Schema.Struct({
  scope: ScopeSchema,
  multiple: Schema.optional(Schema.Boolean),
});

const ChoiceSchema = Schema.Struct({ value: Schema.String });

const SelectSchema = Schema.Struct({
  scope: ScopeSchema,
  options: Schema.optional(Schema.Array(Schema.Struct({ value: Schema.String }))),
});

const ToggleSchema = Schema.Struct({ scope: ScopeSchema });

const AnonymousAttrsSchema = Schema.Struct({ anonymous: Schema.optional(Schema.Boolean) });

export type IntegrationBlockViewerValue = ReadonlyArray<string> | string | boolean;

interface AcceptsViewerValueOptions {
  readonly node: IntegrationBlockTreeNode;
  readonly manifestInput: Option.Option<IntegrationBlockManifestInput>;
  readonly value: IntegrationBlockViewerValue;
}

const viewerScoped = <A extends { readonly scope: "viewer" | "shared" }>(
  schema: Schema.Schema<A, A>,
  node: IntegrationBlockTreeNode,
) =>
  Option.filter(
    Schema.decodeUnknownOption(schema)(node.attrs ?? {}),
    ({ scope }) => scope === "viewer",
  );

const choicesOf = (node: IntegrationBlockTreeNode) =>
  Array.filterMap(node.content ?? [], (choice) =>
    Option.map(Schema.decodeUnknownOption(ChoiceSchema)(choice.attrs ?? {}), ({ value }) => value),
  );

const acceptsChoices = ({ node, manifestInput, value }: AcceptsViewerValueOptions) =>
  Option.exists(
    Option.all({
      group: viewerScoped(ChoiceGroupSchema, node),
      values: Schema.decodeUnknownOption(Schema.Array(Schema.String))(value),
    }),
    ({ group, values }) => {
      const multiple = Option.match(manifestInput, {
        onNone: () => group.multiple === true,
        onSome: (input) => input.multiple === true,
      });
      const allowed = Option.match(manifestInput, {
        onNone: () => choicesOf(node),
        onSome: (input) => Array.intersection(choicesOf(node), input.values),
      });

      return (
        (multiple || values.length <= 1) &&
        Array.every(values, (selected) => Array.contains(allowed, selected))
      );
    },
  );

const acceptsSelect = ({ node, value }: AcceptsViewerValueOptions) =>
  Option.exists(
    Option.all({
      select: viewerScoped(SelectSchema, node),
      selected: Schema.decodeUnknownOption(Schema.String)(value),
    }),
    ({ select, selected }) =>
      Option.match(Option.fromNullable(select.options), {
        onNone: () => true,
        onSome: (options) => Array.some(options, (option) => option.value === selected),
      }),
  );

const acceptsToggle = ({ node, value }: AcceptsViewerValueOptions) =>
  Option.isSome(viewerScoped(ToggleSchema, node)) && Schema.is(Schema.Boolean)(value);

export const acceptsViewerValue = (options: AcceptsViewerValueOptions) =>
  Match.value(options.node.type).pipe(
    Match.when("uiChoiceGroup", () => acceptsChoices(options)),
    Match.when("uiSelect", () => acceptsSelect(options)),
    Match.when("uiToggle", () => acceptsToggle(options)),
    Match.orElse(() => false),
  );

export const anonymousInputNode = (node: IntegrationBlockTreeNode) =>
  Option.exists(
    Schema.decodeUnknownOption(AnonymousAttrsSchema)(node.attrs ?? {}),
    ({ anonymous }) => anonymous === true,
  );

export const viewerInputKind = (value: IntegrationBlockViewerValue): IntegrationBlockInputKind =>
  Match.value(value).pipe(
    Match.when(Match.boolean, () => "toggle" as const),
    Match.when(Match.string, () => "select" as const),
    Match.orElse(() => "choice" as const),
  );

export const viewerSelectedCount = (value: Option.Option<IntegrationBlockViewerValue>) =>
  Option.match(value, {
    onNone: () => 0,
    onSome: (present) =>
      Match.value(present).pipe(
        Match.when(Match.boolean, (on) => (on ? 1 : 0)),
        Match.when(Match.string, () => 1),
        Match.orElse((values) => values.length),
      ),
  });

const comparableViewerValue = (value: IntegrationBlockViewerValue) =>
  Match.value(value).pipe(
    Match.when(Match.boolean, (on) => on),
    Match.when(Match.string, (key) => key),
    Match.orElse((values) => Data.array(Array.sort(values, Order.string))),
  );

export const sameViewerValue = (
  previous: Option.Option<IntegrationBlockViewerValue>,
  next: Option.Option<IntegrationBlockViewerValue>,
) =>
  Equal.equals(
    Option.map(previous, comparableViewerValue),
    Option.map(next, comparableViewerValue),
  );
