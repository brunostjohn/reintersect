import type { BlockUiDocument } from "#isomorphic/blockUi/types.ts";
import { actionButton, actions, line, node, submitButton, text } from "./build.ts";

export const GITHUB_PR_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: {
    catalog: 1,
    summary: "Pull request #1944: review tab with line comments, open, 2 checks failing",
  },
  content: [
    node("uiHeader", { href: "https://github.com/acme/app/pull/1944" }, [
      node("uiHeaderLeading", undefined, [
        node("uiIcon", { name: "git-pull-request", label: "Pull request" }),
      ]),
      node("uiHeaderTitle", undefined, [text("Review tab with line comments #1944")]),
      node("uiHeaderTrailing", undefined, [node("uiStatus", { state: "running", label: "Open" })]),
    ]),
    node("uiMetaList", undefined, [
      node("uiMetaItem", undefined, [
        node("uiPerson", { name: "Bruno", href: "https://github.com/bruno" }),
      ]),
      node("uiMetaItem", { icon: "git-branch" }, [
        text("feat/review-tab", [{ type: "code" }]),
        text(" into "),
        text("dev", [{ type: "code" }]),
      ]),
      node("uiMetaItem", undefined, [text("+1,204 −310")]),
    ]),
    node("uiText", { audience: { kind: "creator" } }, [text("Draft notes only you can see")]),
    node("uiFacts", undefined, [
      node("uiFact", { label: "Reviewers" }, [
        node("uiPerson", { name: "Ada" }),
        text(", "),
        node("uiPerson", { name: "Grace" }),
      ]),
      node("uiFact", { label: "Labels" }, [
        node("uiBadge", { label: "agents", swatch: "#0e8a16" }),
        text(" "),
        node("uiBadge", { label: "ui", swatch: "#1d76db" }),
      ]),
    ]),
    node("uiTabs", undefined, [
      node("uiTab", { label: "Checks", count: 3 }, [
        node("uiSteps", undefined, [
          node("uiStep", { label: "Typecheck", state: "success" }),
          node("uiStep", { label: "Unit tests", state: "failure", description: "2 failed" }),
          node("uiStep", { label: "E2E", state: "skipped" }),
        ]),
      ]),
      node("uiTab", { label: "Files" }, [
        node("uiTable", {
          label: "Changed files",
          columns: [
            { key: "path", label: "Path", kind: "text" },
            { key: "added", label: "Added", kind: "number" },
            { key: "removed", label: "Removed", kind: "number" },
          ],
          rows: [
            {
              key: "1",
              cells: { path: "apps/dashboard/src/review.svelte", added: 420, removed: 12 },
            },
            {
              key: "2",
              cells: { path: "packages/zero/src/queries/review.ts", added: 88, removed: 0 },
            },
          ],
        }),
      ]),
    ]),
    actions(
      actionButton("Approve", "a0", { icon: "check" }),
      node("uiButton", {
        buttonType: "link",
        label: "Open on GitHub",
        href: "https://github.com/acme/app/pull/1944",
      }),
      node("uiMenu", { label: "More" }, [
        node("uiMenuItem", {
          itemType: "action",
          label: "Close pull request",
          action: { ref: "a1" },
          intent: "destructive",
          confirm: { title: "Close #1944?" },
        }),
        node("uiMenuItem", { itemType: "copy", label: "Copy branch", copy: "feat/review-tab" }),
      ]),
    ),
  ],
};

export const POLL_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Poll: where should the offsite be? 7 votes" },
  content: [
    node("uiHeader", undefined, [
      node("uiHeaderLeading", undefined, [node("uiIcon", { name: "chart-bar" })]),
      node("uiHeaderTitle", undefined, [text("Where should the offsite be?")]),
    ]),
    node(
      "uiChoiceGroup",
      {
        input: "i:venue",
        label: "Venue",
        appearance: "list",
        scope: "viewer",
        results: "host",
        anonymous: false,
      },
      [
        node("uiChoice", { value: "lisbon", label: "Lisbon" }),
        node("uiChoice", { value: "dublin", label: "Dublin" }),
        node("uiChoice", { value: "berlin", label: "Berlin" }),
      ],
    ),
    node("uiActions", { audience: { kind: "creator" } }, [actionButton("Close poll", "a0")]),
    node("uiFooter", undefined, [
      node("uiText", { muted: true }, [
        text("Closes "),
        node("uiTime", { datetime: "2026-10-10T17:00:00Z", format: "relative" }),
      ]),
    ]),
  ],
};

export const APPROVAL_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Production deploy of api v2.4.0 awaiting approval" },
  content: [
    node("uiHeader", undefined, [
      node("uiHeaderTitle", undefined, [text("Deploy api v2.4.0 to production")]),
      node("uiHeaderTrailing", undefined, [
        node("uiBadge", { label: "Awaiting approval", tone: "warning" }),
      ]),
    ]),
    node("uiMetrics", undefined, [
      node("uiMetric", {
        label: "Error rate",
        value: 0.002,
        format: "percent",
        delta: { value: -0.001, goodWhen: "down" },
      }),
      node("uiMetric", { label: "p95 latency", value: 180, unit: "ms", trend: [210, 195, 180] }),
    ]),
    node("uiProgress", { label: "Canary", value: 25 }),
    node("uiCallout", { tone: "warning", title: "Change freeze starts Friday" }, [
      line("Approve before Thursday 18:00."),
    ]),
    node("uiSection", { handle: "s:reject", title: "Reject with a reason", collapsed: true }, [
      node("uiForm", { action: { ref: "a1" } }, [
        node("uiTextInput", { input: "reason", label: "Reason", multiline: true, required: true }),
        actions(submitButton("Reject deploy")),
      ]),
    ]),
    actions(
      actionButton("Approve", "a0"),
      node("uiButton", { buttonType: "toggle", label: "Reject", section: "s:reject" }),
    ),
  ],
};

export const AUDIENCE_SLOT_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Release checklist with an admin-only section" },
  content: [
    node("uiHeader", undefined, [node("uiHeaderTitle", undefined, [text("Release checklist")])]),
    node("uiAudienceSlot", { slot: "slot_0" }),
    node("uiSection", { title: "Everyone" }, [
      line("Steps everyone can see"),
      node("uiAudienceSlot", { slot: "slot_1" }),
    ]),
    node("uiColumns", undefined, [
      node("uiColumn", undefined, [line("Left")]),
      node("uiColumn", undefined, [node("uiAudienceSlot", { slot: "slot_2" })]),
    ]),
    actions(node("uiAudienceSlot", { slot: "slot_3" }), actionButton("Open", "a0")),
  ],
};

export const AUDIENCE_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy with admin controls and a note for the requester" },
  content: [
    node("uiHeader", undefined, [node("uiHeaderTitle", undefined, [text("Deploy api")])]),
    node("uiText", { audience: { kind: "creator" } }, [
      text("Only you see this "),
      node("uiBadge", { label: "Draft" }),
    ]),
    node("uiSection", { title: "Admin", audience: { kind: "roles", roles: ["owner", "admin"] } }, [
      line("Rollback steps"),
    ]),
    node("uiColumns", undefined, [
      node("uiColumn", undefined, [line("Everyone")]),
      node("uiColumn", undefined, [
        node("uiStack", { audience: { kind: "members", memberIds: ["member_1"] } }, [
          line("On call"),
        ]),
      ]),
    ]),
    actions(
      node("uiButton", { buttonType: "link", label: "Open", href: "https://example.com/deploy" }),
      actionButton("Approve", "a1", { audience: { kind: "creator" } }),
      actionButton("Roll back", "a0", { audience: { kind: "roles", roles: ["admin"] } }),
    ),
    node("uiFooter", undefined, [line("Updated just now")]),
  ],
};

export const STORED_MEDIA_TREE: BlockUiDocument = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Release owners with their avatars and the build graph" },
  content: [
    node("uiText", undefined, [
      text("Owner "),
      node("uiPerson", { name: "Ada Lovelace", avatarAssetId: "asset_avatar_ada" }),
    ]),
    node("uiAvatarStack", {
      people: [
        { name: "Ada Lovelace", avatarAssetId: "asset_avatar_ada" },
        { name: "Grace Hopper" },
      ],
    }),
    node("uiTable", {
      label: "Owners",
      columns: [{ key: "owner", label: "Owner", kind: "person" }],
      rows: [
        {
          key: "api",
          cells: { owner: { name: "Grace Hopper", avatarAssetId: "asset_avatar_grace" } },
        },
      ],
    }),
    node("uiImage", { assetId: "asset_graph", alt: "Build graph", aspect: "16:9", size: "md" }),
  ],
};
