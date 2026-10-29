import type {
  ConnectorResourceProviderValue,
  ConnectorResourceRecord,
  ExternalReferenceDetails,
  GithubReferenceDetails,
  ReferenceKind,
  ReintersectReferenceDetails,
} from "@reintersect/effect/schema";
import type {
  ReferenceContextProjection,
  ReferenceContextRecordInput,
} from "#referenceContext/types";
import { Array, Match, Option, String } from "effect";
import { detailsContent, NO_CONTENT } from "#referenceContext/detailsContent";

const KIND_LABELS = {
  pull_request: "pull request",
  issue: "issue",
  run: "workflow run",
  job: "workflow job",
  repository: "repository",
  file: "file",
  linear_issue: "issue",
  linear_project: "project",
  linear_cycle: "cycle",
  meeting_notes: "meeting notes",
  web_page: "web page",
  conversation: "conversation",
  message: "message",
  decision: "decision",
  agent_chat: "agent chat",
  call: "call",
  story: "story",
  person: "person",
  circle: "circle",
  integration_item: "integration item",
} as const satisfies Record<ReferenceKind, string>;

const GITHUB_KINDS = {
  pull_request: "pull_request",
  issue: "issue",
  run: "run",
  job: "job",
  repository: "repository",
  file: "file",
  workflow: "run",
} as const satisfies Record<GithubReferenceDetails["kind"], ReferenceKind>;

const LINEAR_KINDS = {
  issue: "linear_issue",
  project: "linear_project",
  cycle: "linear_cycle",
} as const satisfies Record<string, ReferenceKind>;

const REINTERSECT_KINDS = {
  post: "conversation",
  message: "message",
  decision: "decision",
  agent: "agent_chat",
  call: "call",
  story: "story",
  person: "person",
  circle: "circle",
} as const satisfies Record<ReintersectReferenceDetails["kind"], ReferenceKind>;

const RECORD_REF_KINDS: Readonly<Record<string, ReferenceKind>> = {
  "github:pr": "pull_request",
  "github:issue": "issue",
  "github:run": "run",
  "github:job": "job",
  "github:repo": "repository",
  "github:file": "file",
  "github:workflow": "run",
  "linear:issue": "linear_issue",
  "linear:project": "linear_project",
  "linear:cycle": "linear_cycle",
  "reintersect:post": "conversation",
  "reintersect:message": "message",
  "reintersect:decision": "decision",
  "reintersect:agent": "agent_chat",
  "reintersect:call": "call",
  "reintersect:story": "story",
  "reintersect:person": "person",
  "reintersect:circle": "circle",
};

const RECORD_PROVIDER_KINDS = {
  Github: "repository",
  Linear: "linear_issue",
  Granola: "meeting_notes",
  Web: "web_page",
  Reintersect: "conversation",
  Integration: "integration_item",
} as const satisfies Record<ConnectorResourceProviderValue, ReferenceKind>;

const PROVIDER_SOURCE_LABELS = {
  Github: "GitHub",
  Linear: "Linear",
  Granola: "Granola",
  Web: "Web",
  Reintersect: "Reintersect",
  Integration: "Integration",
} as const satisfies Record<ConnectorResourceProviderValue, string>;

const PRIVATE_KINDS: ReadonlyArray<ReferenceKind> = [
  "conversation",
  "message",
  "decision",
  "agent_chat",
  "call",
  "story",
  "person",
  "circle",
];

const SYNCED_PROVIDERS: ReadonlyArray<ConnectorResourceProviderValue> = [
  "Github",
  "Linear",
  "Granola",
];

export const kindLabelOf = (kind: ReferenceKind) => KIND_LABELS[kind];

export const referenceKindOf = (details: ExternalReferenceDetails) =>
  Match.value(details).pipe(
    Match.discriminatorsExhaustive("provider")({
      github: ({ kind }) => GITHUB_KINDS[kind],
      linear: ({ kind }) => LINEAR_KINDS[kind ?? "issue"],
      granola: (): ReferenceKind => "meeting_notes",
      web: (): ReferenceKind => "web_page",
      reintersect: ({ kind }) => REINTERSECT_KINDS[kind],
      integration: (): ReferenceKind => "integration_item",
    }),
  );

const kindOfRecord = ({ externalRef, provider }: ConnectorResourceRecord) =>
  RECORD_REF_KINDS[externalRef.split(":", 2).join(":")] ?? RECORD_PROVIDER_KINDS[provider];

const recordSourceLabel = ({ provider, url }: ConnectorResourceRecord) =>
  (provider === "Web" || provider === "Integration") && URL.canParse(url)
    ? new URL(url).hostname
    : PROVIDER_SOURCE_LABELS[provider];

const detailsTitle = (details: ExternalReferenceDetails) => {
  if ("title" in details) return details.title;
  if (details.kind === "project") return details.name;

  return details.name ?? `Cycle ${details.number}`;
};

const readableInHost = ({ details, host, linked }: ReferenceContextRecordInput) =>
  (details?.provider !== "reintersect" || details.access === "full") &&
  linked !== undefined &&
  (linked.teamId === host.teamId || Array.contains(linked.sharedWithTeamIds, host.teamId));

const withoutGeneratedSummary = (details: ExternalReferenceDetails) =>
  details.provider === "reintersect" && details.kind === "post"
    ? { ...details, description: null }
    : details;

export const recordProjectionOf = (
  input: ReferenceContextRecordInput,
): ReferenceContextProjection => {
  const { body, details, host, nodeTitle, record } = input;
  const kind = details === undefined ? kindOfRecord(record) : referenceKindOf(details);
  const kindLabel = kindLabelOf(kind);
  const withheld = Array.contains(PRIVATE_KINDS, kind) && !readableInHost(input);

  if (withheld)
    return {
      ...NO_CONTENT,
      kind,
      kindLabel,
      sourceLabel: "Reintersect",
      title: String.capitalize(kindLabel),
    };

  if (host.connected && Array.contains(SYNCED_PROVIDERS, record.provider))
    return {
      ...NO_CONTENT,
      kind,
      kindLabel,
      sourceLabel: PROVIDER_SOURCE_LABELS[record.provider],
      title: nodeTitle ?? String.capitalize(kindLabel),
    };

  const readable = Option.match(Option.fromNullable(details), {
    onNone: () => NO_CONTENT,
    onSome: (known) =>
      detailsContent(host.connected ? withoutGeneratedSummary(known) : known, body),
  });

  return {
    ...readable,
    kind,
    kindLabel,
    sourceLabel:
      details?.provider === "web" ? (details.siteName ?? details.host) : recordSourceLabel(record),
    title: details === undefined ? record.title : detailsTitle(details),
  };
};
