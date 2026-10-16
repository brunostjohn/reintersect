import type {
  IntegrationBlockPreview,
  IntegrationReferenceUrlResult,
} from "@reintersect/backend/client";
import type { IntegrationManifest } from "$lib/components/editor/adapters/integrationManifest";
import type { PlaygroundVersionOption } from "./playgroundVersions";
import { m } from "@reintersect/copy/messages";

export const STORY_DEV_APP = {
  id: "app_story",
  name: "Acme Deploys",
  iconAssetId: null,
};

export const STORY_DEV_INSTALL_ID = "install_story_dev";

const storyVersion = (
  number: number,
  status: "preview" | "published",
  source: string,
): PlaygroundVersionOption => ({
  id: `version_story_${number}`,
  number,
  label: m.apps_playground_version_option({
    number,
    status:
      status === "preview" ? m.apps_version_status_preview() : m.apps_version_status_published(),
  }),
  source,
});

export const STORY_DEV_VERSIONS: ReadonlyArray<PlaygroundVersionOption> = [
  storyVersion(9, "preview", "acme/deploys@pull/42/merge"),
  storyVersion(8, "preview", m.apps_versions_by({ name: "Fabia Ortiz" })),
  storyVersion(7, "preview", m.apps_versions_by({ name: "Bruno St John" })),
  storyVersion(6, "published", "acme/deploys@main"),
];

export const STORY_DEV_CURRENT_VERSION = { id: "version_story_7", number: 7 };

export const STORY_DEV_PULL_REQUEST_VERSION_ID = "version_story_9";

const text = (value: string) => ({ type: "uiText", content: [{ type: "text", text: value }] });

const button = (label: string, ref: string) => ({
  type: "uiButton",
  attrs: { buttonType: "action", label, action: { ref } },
});

export const STORY_DEV_MANIFEST: IntegrationManifest = {
  blocks: [
    {
      type: "go-no-go",
      title: "Go or no go",
      description: "Ask the circle whether a release should ship.",
      insertable: true,
      props: {
        $defs: {
          Question: {
            type: "string",
            title: "Question",
            examples: ["Ship web 4211 to production?"],
          },
        },
        type: "object",
        properties: { question: { $ref: "#/$defs/Question" } },
        required: ["question"],
      },
    },
    {
      type: "rollout-status",
      title: "Rollout status",
      insertable: false,
      props: {
        type: "object",
        properties: { deploymentId: { type: "string" } },
        required: ["deploymentId"],
      },
    },
  ],
  references: [
    {
      kind: "deployment",
      title: "Deployment",
      patterns: [{ id: "deployment", pattern: "https://deploy.acme.dev/:project/:deployment" }],
      searchable: true,
      hasBlock: true,
    },
  ],
  messageActions: [],
  commands: [],
  events: [],
};

export const STORY_DEV_SINGLE_BLOCK_MANIFEST: IntegrationManifest = {
  ...STORY_DEV_MANIFEST,
  blocks: STORY_DEV_MANIFEST.blocks.slice(0, 1),
  references: [],
};

export const STORY_DEV_NEEDS_PROPS_MANIFEST: IntegrationManifest = {
  ...STORY_DEV_MANIFEST,
  blocks: [...STORY_DEV_MANIFEST.blocks].reverse(),
};

export const STORY_DEV_ONLY_REFERENCES_MANIFEST: IntegrationManifest = {
  ...STORY_DEV_MANIFEST,
  blocks: [],
};

export const STORY_DEV_JSON_ONLY_MANIFEST: IntegrationManifest = {
  ...STORY_DEV_MANIFEST,
  blocks: [
    {
      type: "release-checklist",
      title: "Release checklist",
      insertable: true,
      props: {
        type: "object",
        properties: {
          steps: {
            type: "array",
            title: "Steps",
            items: { type: "string" },
            examples: [["Run migrations", "Smoke test web", "Post in #releases"]],
          },
        },
        required: ["steps"],
      },
    },
  ],
};

export const STORY_DEV_NO_PROPS_MANIFEST: IntegrationManifest = {
  ...STORY_DEV_MANIFEST,
  blocks: [
    {
      type: "deploy-freeze",
      title: "Deploy freeze",
      description: "Tell the circle that deploys are paused.",
      insertable: true,
      props: { type: "object", properties: {} },
    },
  ],
};

export const STORY_DEV_EMPTY_MANIFEST: IntegrationManifest = {
  blocks: [],
  references: [],
  messageActions: [],
  commands: [],
  events: [],
};

export const STORY_DEV_PREVIEW: IntegrationBlockPreview = {
  blockId: "block_story_preview",
  revision: 0,
  summary: "Ship web 4211 to production? 2 go, 1 no",
  final: false,
  reopenable: true,
  treeText: "Ship web 4211 to production?\nVote: Go, No\nDecide",
  audienceSlots: [
    {
      slot: "slot_0",
      tree: { type: "uiBlock", attrs: { catalog: 1, summary: "Approver notes" }, content: [] },
    },
  ],
  tree: {
    type: "uiBlock",
    attrs: { catalog: 1, summary: "Ship web 4211 to production? 2 go, 1 no" },
    content: [
      text("Ship web 4211 to production?"),
      {
        type: "uiChoiceGroup",
        attrs: {
          input: "i:vote",
          label: "Vote",
          appearance: "list",
          scope: "viewer",
          results: "host",
        },
        content: [
          { type: "uiChoice", attrs: { value: "go", label: "Go" } },
          { type: "uiChoice", attrs: { value: "no", label: "No" } },
        ],
      },
      { type: "uiActions", content: [button("Decide", "a0")] },
    ],
  },
};

const STORY_DEV_REFERENCE_URL = "https://deploy.acme.dev/web/4211";

export const STORY_DEV_REFERENCE_MATCH = {
  kind: "deployment",
  patternId: "deployment",
  params: { project: "web", deployment: "4211" },
};

const storyGranted = {
  provider: "integration",
  appId: STORY_DEV_APP.id,
  kind: "deployment",
  externalId: "web-4211",
  identifier: "integration:app_story:deployment:web-4211",
  url: STORY_DEV_REFERENCE_URL,
  title: "Deploy web 4211",
  description: null,
  subtitle: "Production, us-east",
  status: { state: "success", label: "Live" },
  summary: "Deploy web 4211 is live in production.",
} as const;

export const STORY_DEV_REFERENCE_RESOLVED: IntegrationReferenceUrlResult = {
  _tag: "Resolved",
  url: STORY_DEV_REFERENCE_URL,
  details: {
    ...storyGranted,
    access: "granted",
    block: {
      type: "uiBlock",
      attrs: { catalog: 1, summary: "Deploy web 4211 is live in production." },
      content: [text("Deploy web 4211 is live in production.")],
    },
  },
};

export const STORY_DEV_REFERENCE_WITHHELD: IntegrationReferenceUrlResult = {
  _tag: "Withheld",
  url: STORY_DEV_REFERENCE_URL,
  appId: STORY_DEV_APP.id,
  kind: "deployment",
  access: "forbidden",
};

export const STORY_DEV_REFERENCE_FAILED: IntegrationReferenceUrlResult = {
  _tag: "Failed",
  url: STORY_DEV_REFERENCE_URL,
  appId: STORY_DEV_APP.id,
  kind: "deployment",
};

export const STORY_DEV_REFERENCE_UNMATCHED: IntegrationReferenceUrlResult = {
  _tag: "Unmatched",
  url: "https://example.com/elsewhere",
};
