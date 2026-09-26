import type { MarkType } from "@tiptap/pm/model";
import type { MentionLinkNode, MentionLinkResolver } from "#svelte/nodes/mention/index.ts";
import { type Editor, Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";

interface PasteMentionLinksOptions {
  resolveLink?: MentionLinkResolver;
  deferToReferences?: (url: URL) => boolean;
}

type PendingLinkMeta =
  | { action: "add"; from: number; to: number; token: symbol }
  | { action: "remove"; token: symbol };

const pendingMentionLinksKey = new PluginKey<DecorationSet>("pendingMentionLinks");

const parseStandaloneUrl = (event: ClipboardEvent) => {
  const text = event.clipboardData?.getData("text/plain") ?? "";
  if (!text || text !== text.trim() || /[\r\n]/u.test(text)) return;

  try {
    const url = new URL(text);
    if (url.protocol !== "http:" && url.protocol !== "https:") return;
    return { text, url };
  } catch {
    return;
  }
};

interface FinishResolutionOptions {
  editor: Editor;
  node?: MentionLinkNode;
  linkType?: MarkType;
  text: string;
  token: symbol;
  view: EditorView;
}

const finishResolution = ({
  editor,
  node,
  linkType,
  text,
  token,
  view,
}: FinishResolutionOptions) => {
  if (editor.isDestroyed) return;

  const { state } = view;
  const decorations = pendingMentionLinksKey.getState(state);
  const [pending] = decorations?.find(undefined, undefined, (spec) => spec.token === token) ?? [
    undefined,
  ];
  if (!pending) return;

  const { content } = state.doc.slice(pending.from, pending.to);
  const textNode = content.childCount === 1 ? content.firstChild : undefined;
  const unchanged = textNode?.isText && textNode.text === text;
  const linked = linkType
    ? textNode?.marks.find((mark) => mark.type === linkType)?.attrs.href === text
    : true;
  const removeMeta: PendingLinkMeta = { action: "remove", token };

  if (!(node && unchanged && linked)) {
    view.dispatch(state.tr.setMeta(pendingMentionLinksKey, removeMeta));
    return;
  }

  const mention = state.schema.nodeFromJSON(node);
  const $to = state.doc.resolve(pending.to);
  const replacement =
    $to.parent.isTextblock && $to.parentOffset === $to.parent.content.size
      ? [mention, state.schema.text(" ")]
      : mention;
  view.dispatch(
    state.tr
      .replaceWith(pending.from, pending.to, replacement)
      .setMeta(pendingMentionLinksKey, removeMeta)
      .setMeta("addToHistory", false),
  );
};

export const PasteMentionLinks = Extension.create<PasteMentionLinksOptions>({
  name: "pasteMentionLinks",
  priority: 1100,

  addOptions() {
    return { resolveLink: undefined, deferToReferences: undefined };
  },

  addProseMirrorPlugins() {
    const { editor } = this;
    const { resolveLink, deferToReferences } = this.options;
    const resolveUnclaimed = (url: URL) =>
      deferToReferences?.(url) ? undefined : resolveLink?.(url);

    return [
      new Plugin<DecorationSet>({
        key: pendingMentionLinksKey,
        state: {
          init: () => DecorationSet.empty,
          apply(transaction, decorations) {
            const mapped = decorations.map(transaction.mapping, transaction.doc);
            const meta = transaction.getMeta(pendingMentionLinksKey) as PendingLinkMeta | undefined;
            if (!meta) return mapped;

            if (meta.action === "add") {
              return mapped.add(transaction.doc, [
                Decoration.inline(meta.from, meta.to, {}, { token: meta.token }),
              ]);
            }

            return mapped.remove(
              mapped.find(undefined, undefined, (spec) => spec.token === meta.token),
            );
          },
        },
        props: {
          decorations: (state) => pendingMentionLinksKey.getState(state),
          handlePaste(view, event) {
            if (!(resolveLink && view.state.selection.empty)) return false;

            const parsed = parseStandaloneUrl(event);
            if (!parsed) return false;

            const { schema, selection } = view.state;
            const mentionType = schema.nodes.mention;
            const linkType = schema.marks.link;
            if (!mentionType) return false;
            if (!selection.$from.parent.type.contentMatch.matchType(mentionType)) return false;

            const resolution = resolveUnclaimed(parsed.url);
            if (!resolution) return false;

            const token = Symbol(parsed.text);
            const { from } = selection;
            const to = from + parsed.text.length;
            const transaction = view.state.tr.insertText(parsed.text, from);
            if (linkType) {
              const marks = (view.state.storedMarks ?? selection.$from.marks()).filter(
                (mark) => mark.type !== linkType,
              );
              transaction
                .addMark(from, to, linkType.create({ href: parsed.text }))
                .setStoredMarks(marks);
            }
            transaction.setMeta(pendingMentionLinksKey, { action: "add", from, to, token });

            event.preventDefault();
            view.dispatch(transaction);

            const finish = (node?: MentionLinkNode) =>
              finishResolution({
                editor,
                node,
                linkType,
                text: parsed.text,
                token,
                view,
              });

            void Promise.resolve(resolution).then(finish, () => finish());
            return true;
          },
        },
      }),
    ];
  },
});
