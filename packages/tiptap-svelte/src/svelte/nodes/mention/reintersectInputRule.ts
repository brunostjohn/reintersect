import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";
import { reintersectMentionNode } from "@reintersect/tiptap/isomorphic";
import { InputRule } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import { Array, Option, pipe } from "effect";
import { getMentionPinnedItems } from "./pinnedItems.ts";

interface TypedRangeOptions {
  readonly state: EditorState;
  readonly from: number;
  readonly to: number;
}

const TYPED_REINTERSECT_MENTION = /(?:^|\s)(@reintersect) $/i;

const SHIELDED_ANCESTORS: ReadonlySet<string> = new Set(["codeBlock", "quote", "blockquote"]);

const acceptsMention = ($from: ResolvedPos) =>
  pipe(
    Option.fromNullable($from.doc.type.schema.nodes.mention),
    Option.exists((mention) => $from.parent.type.contentMatch.matchType(mention) !== null),
  );

const insideShieldedAncestor = ($from: ResolvedPos) =>
  Array.some(Array.range(0, $from.depth), (depth) =>
    SHIELDED_ANCESTORS.has($from.node(depth).type.name),
  );

const carriesCodeMark = ({ state, from, to }: TypedRangeOptions) =>
  pipe(
    Option.fromNullable(state.schema.marks.code),
    Option.exists(
      (code) =>
        state.doc.rangeHasMark(from, to, code) ||
        code.isInSet(state.storedMarks ?? state.doc.resolve(to).marks()) !== undefined,
    ),
  );

const acceptsTypedMention = (options: TypedRangeOptions) => {
  const $from = options.state.doc.resolve(options.from);

  return acceptsMention($from) && !insideShieldedAncestor($from) && !carriesCodeMark(options);
};

const replacedRangeEnd = (state: EditorState, to: number) =>
  state.doc.resolve(to).nodeAfter?.text?.startsWith(" ") ? to + 1 : to;

export const reintersectMentionInputRule = (contexts: ReadonlyMap<unknown, unknown>) =>
  new InputRule({
    find: TYPED_REINTERSECT_MENTION,
    handler: ({ state, range, match }) => {
      const from = range.from + match[0].indexOf("@");

      return pipe(
        Option.fromNullable(getMentionPinnedItems(contexts)),
        Option.flatMap((pinned) =>
          pipe(
            Array.findFirst(pinned.items, (item) => item.type === "reintersect"),
            Option.map((item) => ({ pinned, item })),
          ),
        ),
        Option.filter(() => acceptsTypedMention({ state, from, to: range.to })),
        Option.match({
          onNone: () => null,
          onSome: ({ pinned, item }) => {
            const to = replacedRangeEnd(state, range.to);
            const { schema, tr } = state;
            const mention = schema.nodeFromJSON(reintersectMentionNode());

            closeHistory(tr.replaceWith(from, to, [mention, schema.text(" ")]));
            pinned.onInserted?.(item, "typed");
          },
        }),
      );
    },
  });
