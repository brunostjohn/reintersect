import type {
  BlockUiDocument,
  BlockUiMark,
  BlockUiNode,
} from "@reintersect/tiptap/isomorphic/blockUi";
import type { BlockUiAssetAdapter, BlockUiFrameHost } from "./types.ts";

interface NodeAttrs {
  readonly [key: string]: unknown;
}

interface HeaderOptions {
  readonly title: ReadonlyArray<BlockUiNode>;
  readonly href?: string;
  readonly leading?: ReadonlyArray<BlockUiNode>;
  readonly trailing?: ReadonlyArray<BlockUiNode>;
}

const APP_ICON_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%233559d4'/><path d='M9 20.5 16 9l7 11.5h-4.2L16 15.6l-2.8 4.9z' fill='white'/></svg>";

export const STORY_APP_ICON_URL = `data:image/svg+xml;utf8,${APP_ICON_SVG}`;

const AVATAR_SVG =
  "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' fill='%237c3aed'/><circle cx='16' cy='13' r='6' fill='%23c4b5fd'/><path d='M5 32c1-7 6-10 11-10s10 3 11 10z' fill='%23c4b5fd'/></svg>";

export const STORY_ASSETS: BlockUiAssetAdapter = {
  imageUrl: (assetId) =>
    assetId === "avatar_ada" ? `data:image/svg+xml;utf8,${AVATAR_SVG}` : undefined,
};

export const STORY_HOST: BlockUiFrameHost = {
  attribution: { name: "Acme Deploys", iconUrl: STORY_APP_ICON_URL },
};

export const block = (
  summary: string,
  ...content: ReadonlyArray<BlockUiNode>
): BlockUiDocument => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content,
});

export const node = (
  type: string,
  attrs?: NodeAttrs,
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

export const link = (href: string): BlockUiMark => ({
  type: "link",
  attrs: { href, target: "_blank", rel: "noopener noreferrer nofollow", class: null, title: null },
});

export const BOLD: BlockUiMark = { type: "bold" };

export const CODE: BlockUiMark = { type: "code" };

export const ITALIC: BlockUiMark = { type: "italic" };

export const uiText = (attrs: NodeAttrs | undefined, ...content: ReadonlyArray<BlockUiNode>) =>
  node("uiText", attrs, content);

export const line = (value: string, attrs?: NodeAttrs) => uiText(attrs, text(value));

export const paragraph = (...content: ReadonlyArray<BlockUiNode>) =>
  node("paragraph", undefined, content);

export const icon = (name: string, attrs?: NodeAttrs) => node("uiIcon", { name, ...attrs });

export const time = (datetime: string, format?: string) =>
  node("uiTime", format === undefined ? { datetime } : { datetime, format });

export const header = ({ title, href, leading, trailing }: HeaderOptions) =>
  node("uiHeader", href === undefined ? undefined : { href }, [
    ...(leading === undefined ? [] : [node("uiHeaderLeading", undefined, leading)]),
    node("uiHeaderTitle", undefined, title),
    ...(trailing === undefined ? [] : [node("uiHeaderTrailing", undefined, trailing)]),
  ]);

export const isoFromNow = (ms: number) => new Date(Date.now() + ms).toISOString();

export const badge = (attrs: NodeAttrs) => node("uiBadge", attrs);

export const status = (state: string, label?: string) =>
  node("uiStatus", label === undefined ? { state } : { state, label });

export const person = (name: string, attrs?: NodeAttrs) => node("uiPerson", { name, ...attrs });

export const footer = (...content: ReadonlyArray<BlockUiNode>) =>
  node("uiFooter", undefined, content);

export const section = (attrs: NodeAttrs, ...content: ReadonlyArray<BlockUiNode>) =>
  node("uiSection", attrs, content);

export const stack = (...content: ReadonlyArray<BlockUiNode>) =>
  node("uiStack", undefined, content);

export const columns = (...columnContent: ReadonlyArray<ReadonlyArray<BlockUiNode>>) =>
  node(
    "uiColumns",
    undefined,
    columnContent.map((content) => node("uiColumn", undefined, content)),
  );

export const divider = () => node("uiDivider");

export const actions = (...labels: ReadonlyArray<string>) =>
  node(
    "uiActions",
    undefined,
    labels.map((label) =>
      node("uiButton", { buttonType: "link", label, href: "https://example.com/" }),
    ),
  );
