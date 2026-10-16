import type { ActionCall, ActionTable, BlockTree, TestViewer, TreeNode } from "./types";
import { Array, Match, Option, pipe, Record, Schema } from "effect";
import { blockUiText } from "#blockCatalog";

export interface ButtonConfirm {
  readonly title: string;
  readonly body?: string;
}

export interface ButtonInfo {
  readonly label: string;
  readonly buttonType: string;
  readonly action: ActionCall | undefined;
  readonly confirm: ButtonConfirm | undefined;
  readonly intent: "destructive" | undefined;
  readonly href: string | undefined;
  readonly node: TreeNode;
}

export interface AudienceContext {
  readonly viewer: TestViewer;
  readonly creatorId: string | undefined;
}

interface Located {
  readonly node: TreeNode;
  readonly form: TreeNode | undefined;
}

const AudienceSchema = Schema.Union(
  Schema.Struct({ kind: Schema.Literal("creator") }),
  Schema.Struct({ kind: Schema.Literal("members"), memberIds: Schema.Array(Schema.String) }),
  Schema.Struct({ kind: Schema.Literal("roles"), roles: Schema.Array(Schema.String) }),
);

const ButtonAttrsSchema = Schema.Struct({
  label: Schema.String,
  buttonType: Schema.optionalWith(Schema.String, { default: () => "action" }),
  action: Schema.optional(Schema.Struct({ ref: Schema.String })),
  confirm: Schema.optional(
    Schema.Struct({ title: Schema.String, body: Schema.optional(Schema.String) }),
  ),
  intent: Schema.optional(Schema.Literal("destructive")),
  href: Schema.optional(Schema.String),
});

const FormAttrsSchema = Schema.Struct({ action: Schema.Struct({ ref: Schema.String }) });

export const findNodes = (node: TreeNode, type: string): ReadonlyArray<TreeNode> => [
  ...(node.type === type ? [node] : []),
  ...Array.flatMap(node.content ?? [], (child) => findNodes(child, type)),
];

export const textOf = (node: TreeNode) =>
  blockUiText({
    type: "uiBlock",
    attrs: { catalog: 1, summary: "" },
    content: node.type === "uiBlock" ? (node.content ?? []) : [node],
  });

const locate = (node: TreeNode, form: TreeNode | undefined): ReadonlyArray<Located> => {
  const owner = node.type === "uiForm" ? node : form;

  return [{ node, form }, ...Array.flatMap(node.content ?? [], (child) => locate(child, owner))];
};

const refOf = (located: Located, ref: string | undefined) =>
  ref ??
  Option.getOrUndefined(
    Option.map(
      Schema.decodeUnknownOption(FormAttrsSchema)(located.form?.attrs ?? {}),
      ({ action }) => action.ref,
    ),
  );

const controlAttrs = ({ attrs = {} }: TreeNode) => ({
  ...attrs,
  buttonType: attrs.buttonType ?? attrs.itemType,
});

const buttonInfo = (located: Located, actions: ActionTable) =>
  Option.map(Schema.decodeUnknownOption(ButtonAttrsSchema)(controlAttrs(located.node)), (attrs) => {
    const ref =
      attrs.buttonType === "submit" ? refOf(located, undefined) : refOf(located, attrs.action?.ref);

    return {
      label: attrs.label,
      buttonType: attrs.buttonType,
      action: ref === undefined || attrs.buttonType === "link" ? undefined : actions[ref],
      confirm: attrs.confirm,
      intent: attrs.intent,
      href: attrs.href,
      node: located.node,
    } satisfies ButtonInfo;
  });

export const buttonsOf = (tree: TreeNode, actions: ActionTable): ReadonlyArray<ButtonInfo> =>
  pipe(
    locate(tree, undefined),
    Array.filter(({ node }) => node.type === "uiButton" || node.type === "uiMenuItem"),
    Array.filterMap((located) => buttonInfo(located, actions)),
  );

export const buttonOf = (tree: TreeNode, actions: ActionTable, label: string) =>
  Array.findFirst(buttonsOf(tree, actions), (button) => button.label === label);

const isAdmin = (viewer: TestViewer) => viewer.role === "admin" || viewer.role === "owner";

const admits = (audience: unknown, { creatorId, viewer }: AudienceContext) =>
  Option.match(Schema.decodeUnknownOption(AudienceSchema)(audience), {
    onNone: () => true,
    onSome: (decoded) =>
      Match.value(decoded).pipe(
        Match.discriminatorsExhaustive("kind")({
          creator: () =>
            creatorId === undefined ? isAdmin(viewer) : viewer.memberId === creatorId,
          members: ({ memberIds }) => memberIds.includes(viewer.memberId),
          roles: ({ roles }) => roles.includes(viewer.role),
        }),
      ),
  });

const withoutAudience = (node: TreeNode): TreeNode =>
  node.attrs?.audience === undefined
    ? node
    : { ...node, attrs: Record.remove(node.attrs, "audience") };

const projectNode = (node: TreeNode, context: AudienceContext): Option.Option<TreeNode> =>
  admits(node.attrs?.audience, context)
    ? Option.some(
        withoutAudience(
          node.content === undefined
            ? node
            : {
                ...node,
                content: Array.filterMap(node.content, (child) => projectNode(child, context)),
              },
        ),
      )
    : Option.none();

export const treeFor = (tree: BlockTree, context: AudienceContext): BlockTree => ({
  ...tree,
  content: Array.filterMap(tree.content, (child) => projectNode(child, context)),
});
