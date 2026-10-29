import { singleLineText } from "@reintersect/effect/schema";
import { Array, pipe } from "effect";
import { promptContextValue } from "./contextValue";

export type ExecutionResourceRelationship = "linked" | "links here" | "commented" | "related";

export type ExecutionLinkRelationship = "mentions" | "mentioned in" | "related";

export const EXECUTION_RESOURCE_KINDS = [
  "repository",
  "pull request",
  "workflow",
  "run",
  "job",
  "file",
  "issue",
  "project",
  "cycle",
  "comment",
  "note",
  "web page",
  "conversation",
  "message",
  "decision",
  "agent chat",
  "call",
  "story",
  "person",
  "circle",
  "integration item",
] as const;

export type ExecutionResourceKind = (typeof EXECUTION_RESOURCE_KINDS)[number];

export const EXECUTION_RESOURCE_GONE_LABEL = "removed at the provider";

export interface ExecutionBriefResource {
  readonly provider: string;
  readonly kind: ExecutionResourceKind;
  readonly title: string;
  readonly state: string | null;
  readonly status: string | null;
  readonly gone: boolean;
  readonly url: string | null;
  readonly author: string | null;
  readonly description: string | null;
  readonly relationship: ExecutionResourceRelationship;
  readonly reason: string | null;
}

export interface ExecutionBriefLinkedPost {
  readonly title: string;
  readonly permalink: string;
  readonly relationship: ExecutionLinkRelationship;
  readonly reason: string | null;
}

export interface ExecutionBriefOptions {
  readonly resources: ReadonlyArray<ExecutionBriefResource>;
  readonly linkedPosts: ReadonlyArray<ExecutionBriefLinkedPost>;
}

const EXECUTION_BRIEF_HEADING = "## Execution brief";

const EXECUTION_BRIEF_INTRO = `The Conversation you were pointed at carries a Resources ledger: the pull requests, issues, runs,
Granola notes, and Linear projects and cycles bound to it, and the other Conversations it is linked
to. Everyone in the Circle sees the same ledger beside the Conversation, so you may name and discuss
these items in your reply the way you discuss the Conversation itself. Each line opens with what the
item is, then the status Reintersect last read from the provider. The relationship on each line says
how it got there, and a related item was matched by Reintersect rather than linked by a person.`;

export const EXECUTION_BRIEF_INSTRUCTION = `Learn what they hold before you decide anything. Open every url above with your tools and read the
pull request, issue, or note behind it: its state, its description, and the discussion on it. Read
every Conversation listed here with ReadConversation. When a link points to a message, pass its id in
position { kind: "around", messageId }; continue with previous or next as needed. Note what
has already been decided, what is still open, and the constraints these resources fix, and let them
correct what the request seemed to imply. A resource that turns out to be stale, closed, or unrelated
is itself a finding; say so rather than working from it. A resource marked
${EXECUTION_RESOURCE_GONE_LABEL} is gone: never open it or work from it, and report it as a finding
of its own.

Settle the task in one short paragraph before you act on it: what you are doing, on what, and which
of these resources decided it. That paragraph is the task you inferred, so write it into the report
at the end of the turn and let the work you did follow the reading you settled on.

Ask only what the resources cannot answer. Once they leave two materially different readings of the
task standing, that is a multiChoice call, with what you found in the options. Never ask for
something a linked pull request, issue, note, or Conversation already tells you.`;

const countLabel = (count: number, singular: string, plural: string) =>
  `${count} ${count === 1 ? singular : plural}`;

const countsLine = ({ linkedPosts, resources }: ExecutionBriefOptions) =>
  pipe(
    [
      resources.length === 0
        ? []
        : [countLabel(resources.length, "connected item", "connected items")],
      linkedPosts.length === 0
        ? []
        : [countLabel(linkedPosts.length, "linked Conversation", "linked Conversations")],
    ],
    Array.flatten,
    Array.join(", "),
  );

const filled = (value: string | null): value is string => value !== null && value !== "";

const relationshipLabel = (relationship: string, reason: string | null) =>
  filled(reason) ? `${relationship}, ${promptContextValue(reason)}` : relationship;

const detailParts = (resource: ExecutionBriefResource) =>
  pipe(
    [
      [promptContextValue(resource.provider)],
      [relationshipLabel(resource.relationship, resource.reason)],
      filled(resource.status) ? [promptContextValue(resource.status)] : [],
      filled(resource.author) ? [`by ${promptContextValue(resource.author)}`] : [],
      resource.gone ? [EXECUTION_RESOURCE_GONE_LABEL] : [],
    ],
    Array.flatten,
    Array.join(", "),
  );

const resourceLine = (resource: ExecutionBriefResource) => {
  const title = promptContextValue(resource.title);
  const head = `- ${resource.kind} "${title}" (${detailParts(resource)})`;
  const url = resource.url === null ? "" : ` ${resource.url}`;
  const description = filled(resource.description)
    ? `\n  ${promptContextValue(singleLineText(resource.description))}`
    : "";

  return `${head}${url}${description}`;
};

const linkedPostLine = (post: ExecutionBriefLinkedPost) =>
  `- ${promptContextValue(post.title)} (${relationshipLabel(post.relationship, post.reason)}) ${post.permalink}`;

export const executionBriefSection = (options: ExecutionBriefOptions) => {
  const blocks = [
    ...(options.resources.length === 0
      ? []
      : [`Connected items:\n${Array.map(options.resources, resourceLine).join("\n")}`]),
    ...(options.linkedPosts.length === 0
      ? []
      : [`Linked Conversations:\n${Array.map(options.linkedPosts, linkedPostLine).join("\n")}`]),
  ];

  if (blocks.length === 0) return "";

  return [
    EXECUTION_BRIEF_HEADING,
    `${EXECUTION_BRIEF_INTRO} This one holds ${countsLine(options)}.`,
    ...blocks,
    EXECUTION_BRIEF_INSTRUCTION,
  ].join("\n\n");
};
