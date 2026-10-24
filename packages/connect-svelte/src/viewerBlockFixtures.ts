// i18n-ignore-file: story fixture content stands in for an app's block output and a member's replies
import type { ViewIntegrationBlock, ViewReply, ViewReplyRow, ViewResources } from "./types";
import { EMPTY_VIEWER_RESOURCES } from "./viewerResources";
import { AARON, MARA } from "./viewerStoryFixtures";

export const APP_ICON_URL =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='7' fill='%23d4572f'/></svg>";

export const BLOCK_APP = {
  id: "app_acme_deploys",
  name: "Acme Deploys",
  iconUrl: null,
  workspaceName: null,
  system: false,
};

const PEER_BLOCK_APP = {
  id: "app_rocicorp_deploys",
  name: "Rocicorp Deploys",
  iconUrl: APP_ICON_URL,
  workspaceName: "Rocicorp",
  system: false,
};

export const DEPLOY_BLOCK_ID = "block_deploy";

export const CHECKLIST_BLOCK_ID = "block_checklist";

export const UNSHARED_BLOCK_ID = "block_unshared";

export const DEPLOY_SUMMARY = "web v2.4.0 is on canary and waiting to be promoted to production.";

export const CANARY_ASSET_ID = "asset_canary";

interface NodeAttrs {
  readonly [key: string]: unknown;
}

const text = (value: string) => ({ type: "text", text: value });

const node = (type: string, attrs?: NodeAttrs, content?: ReadonlyArray<object>) => ({
  type,
  ...(attrs === undefined ? {} : { attrs }),
  ...(content === undefined ? {} : { content }),
});

const line = (value: string) => node("uiText", undefined, [text(value)]);

const header = (title: string) =>
  node("uiHeader", undefined, [node("uiHeaderTitle", undefined, [text(title)])]);

const tree = (summary: string, ...content: ReadonlyArray<object>) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary },
  content,
});

interface BlockAtomOptions {
  readonly blockId: string;
  readonly blockType: string;
  readonly title: string;
  readonly summary: string;
}

const blockAtom = ({ blockId, blockType, title, summary }: BlockAtomOptions) =>
  node("integrationBlock", { blockId, appId: BLOCK_APP.id, blockType, title, summary });

const DEPLOY_TREE = tree(
  DEPLOY_SUMMARY,
  header("Deploy web v2.4.0"),
  node("uiFacts", undefined, [
    node("uiFact", { label: "Environment" }, [text("Production")]),
    node("uiFact", { label: "Commit" }, [text("4f1c2e9")]),
  ]),
  line("Canary has been healthy for 30 minutes."),
  node(
    "uiChoiceGroup",
    {
      input: "verdict",
      label: "Ship it?",
      appearance: "segmented",
      scope: "viewer",
      results: "host",
    },
    [
      node("uiChoice", { value: "go", label: "Go" }),
      node("uiChoice", { value: "hold", label: "Hold" }),
    ],
  ),
  node("uiImage", {
    assetId: CANARY_ASSET_ID,
    alt: "Canary error rate",
    aspect: "16:9",
    size: "md",
  }),
  node("uiActions", undefined, [
    node("uiButton", { buttonType: "action", label: "Promote" }),
    node("uiButton", {
      buttonType: "link",
      label: "Open in Vercel",
      href: "https://vercel.com/acme/web/deployments/42",
    }),
  ]),
);

const CHECKLIST_TREE = tree(
  "Release checklist for web v2.4.0.",
  header("Release checklist"),
  line("QA signed off on Friday. Docs and the changelog are ready."),
  node("uiAudienceSlot", { slot: "slot_admins" }),
  line("Ship after the Monday standup."),
);

const deployBlock = (canaryUrl: string): ViewIntegrationBlock => ({
  app: BLOCK_APP,
  tree: DEPLOY_TREE,
  summary: DEPLOY_SUMMARY,
  revision: 4,
  final: false,
  tallies: [
    { input: "verdict", value: "go", count: 3 },
    { input: "verdict", value: "hold", count: 1 },
  ],
  assets: { [CANARY_ASSET_ID]: canaryUrl },
});

const CHECKLIST_BLOCK: ViewIntegrationBlock = {
  app: PEER_BLOCK_APP,
  tree: CHECKLIST_TREE,
  summary: "Release checklist for web v2.4.0.",
  revision: 2,
  final: true,
  tallies: [],
  assets: {},
};

const reply = (row: Omit<ViewReply, "kind" | "reactions" | "editedAt">): ViewReply => ({
  kind: "reply",
  reactions: [],
  editedAt: null,
  ...row,
});

interface BlockReplyOptions {
  readonly id: string;
  readonly author: ViewReply["author"];
  readonly sortPath: string;
  readonly content: ReadonlyArray<object>;
}

const blockReply = ({ id, author, sortPath, content }: BlockReplyOptions) =>
  reply({
    id,
    author,
    content: { type: "doc", content: [...content] },
    createdAt: `2026-09-26T09:${sortPath.slice(-2)}:00.000Z`,
    repliesToId: null,
    fileIds: [],
    sortPath,
    depth: 0,
    rootReplyId: id,
  });

const DEPLOY_BLOCK_NODE = blockAtom({
  blockId: DEPLOY_BLOCK_ID,
  blockType: "deploy",
  title: "Deploy web v2.4.0",
  summary: "web v2.4.0 is on canary.",
});

export const INTEGRATION_BLOCK_REPLIES: ReadonlyArray<ViewReplyRow> = [
  blockReply({
    id: "reply_deploy",
    author: MARA,
    sortPath: "0001",
    content: [
      node("paragraph", undefined, [text("Promoting once the canary settles:")]),
      DEPLOY_BLOCK_NODE,
    ],
  }),
  blockReply({
    id: "reply_checklist",
    author: AARON,
    sortPath: "0002",
    content: [
      blockAtom({
        blockId: CHECKLIST_BLOCK_ID,
        blockType: "checklist",
        title: "Release checklist",
        summary: "Release checklist for web v2.4.0.",
      }),
    ],
  }),
  blockReply({
    id: "reply_unshared",
    author: AARON,
    sortPath: "0003",
    content: [
      blockAtom({
        blockId: UNSHARED_BLOCK_ID,
        blockType: "incident",
        title: "Incident 212",
        summary: "Checkout errors in eu-west are back to normal.",
      }),
    ],
  }),
];

export const integrationBlockResources = (canaryUrl: string): ViewResources => ({
  ...EMPTY_VIEWER_RESOURCES,
  integrationBlocks: {
    [DEPLOY_BLOCK_ID]: deployBlock(canaryUrl),
    [CHECKLIST_BLOCK_ID]: CHECKLIST_BLOCK,
  },
});
