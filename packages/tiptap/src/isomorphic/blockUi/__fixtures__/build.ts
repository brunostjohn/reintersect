import type { BlockUiDocument, BlockUiMark, BlockUiNode } from "#isomorphic/blockUi/types.ts";

export const block = (...content: ReadonlyArray<BlockUiNode>): BlockUiDocument => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Fixture block" },
  content,
});

export const node = (
  type: string,
  attrs?: { readonly [key: string]: unknown },
  content?: ReadonlyArray<BlockUiNode>,
): BlockUiNode => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content }),
});

export const text = (value: string, marks?: ReadonlyArray<BlockUiMark>): BlockUiNode => ({
  type: "text",
  text: value,
  ...(marks === undefined ? {} : { marks }),
});

export const uiText = (...content: ReadonlyArray<BlockUiNode>) =>
  node("uiText", undefined, content);

export const line = (value: string) => uiText(text(value));

export const paragraph = (...content: ReadonlyArray<BlockUiNode>) =>
  node("paragraph", undefined, content);

export const link = (href: string): BlockUiMark => ({
  type: "link",
  attrs: {
    href,
    target: "_blank",
    rel: "noopener noreferrer nofollow",
    class: null,
    title: null,
  },
});

export const actionButton = (label: string, ref: string, attrs = {}) =>
  node("uiButton", { buttonType: "action", label, action: { ref }, ...attrs });

export const submitButton = (label: string) => node("uiButton", { buttonType: "submit", label });

export const actions = (...buttons: ReadonlyArray<BlockUiNode>) =>
  node("uiActions", undefined, buttons);

export const header = (title: string, trailing?: BlockUiNode) =>
  node("uiHeader", undefined, [
    node("uiHeaderTitle", undefined, [text(title)]),
    ...(trailing === undefined ? [] : [node("uiHeaderTrailing", undefined, [trailing])]),
  ]);
