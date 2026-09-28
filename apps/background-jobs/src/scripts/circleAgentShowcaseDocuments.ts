import type { ReplyMember } from "#circleAgent/replyTypes";
import type { AgentUIMessage } from "#exports/ai/index";
import {
  detailsNode,
  documentNode,
  paragraphNode,
  personMentionNode,
  reintersectMentionNode,
  textDocument,
  textNode,
  textParagraphNode,
} from "@reintersect/tiptap/isomorphic";
import { assistantPlaceholderMessage } from "@reintersect/zero/mutations";

export const SHOWCASE_TITLE = "Reintersect showcase";

export const SHOWCASE_BODY =
  "This conversation is seeded by a dev script so every reply Reintersect can give shows up in one place. Re-running the script replaces it.";

export const DECISION_TITLE = "Ship a replication-lag alarm and a manual reset runbook";

export const INSUFFICIENT_REASON =
  "Nobody has said who owns the rollback yet, so there's nothing to decide.";

export const LINEAR_ISSUE_URL = "https://linear.app/reintersect/issue/INC-42/rollback-runbook";

export const LINEAR_ISSUE_TITLE = "Rollback runbook";

export const REMEMBERED_FACT =
  "Billing migrations ship behind a flag and never during the EU freeze.";

const RUN_NOTE_LEAD = "Requested by mentioning Reintersect in this conversation.";

const SETTLED_ANSWER =
  "The billing migration stalled for 38 minutes on Tuesday after the replica fell behind. Payments kept working, and invoices caught up once the replica recovered.";

const SETTLED_OUTCOME = "Summarised the outage for the status page and posted the draft here.";

const SHOWCASE_TRACE_ID = "circle-agent-showcase";

export const mentionReplyDocument = (text: string) =>
  documentNode([paragraphNode([reintersectMentionNode(), textNode(` ${text}`)])]);

export const personMentionReplyDocument = (member: ReplyMember, text: string) =>
  documentNode([paragraphNode([personMentionNode(member.id, member.name), textNode(` ${text}`)])]);

interface BillingAnswerOptions {
  readonly citedUrl: string;
  readonly rollbackOwner: ReplyMember;
}

export const billingAnswerMarkdown = ({ citedUrl, rollbackOwner }: BillingAnswerOptions) =>
  `You agreed to ship the billing migration behind a flag on Friday. ${rollbackOwner.name} owns the rollback plan [billing migration plan](${citedUrl}). The open question is the EU freeze window.`;

export const runNote = (brief: string) => textDocument([RUN_NOTE_LEAD, brief]);

export const decisionDocument = documentNode([
  textParagraphNode("Ship a replication-lag alarm and document the manual reset path this sprint."),
  detailsNode({
    title: "Context",
    content: [
      textParagraphNode(
        "The team chose a small, observable recovery path before investing in full automation.",
      ),
    ],
  }),
]);

interface SettledRunMessageOptions {
  readonly id: string;
  readonly startedAt: number;
  readonly finishedAt: number;
}

export const settledRunMessage = ({ id, startedAt, finishedAt }: SettledRunMessageOptions) => {
  const placeholder = assistantPlaceholderMessage(id, startedAt);

  return {
    ...placeholder,
    parts: [
      ...placeholder.parts,
      { type: "text", text: SETTLED_ANSWER, state: "done" },
      {
        type: "tool-TaskComplete",
        toolCallId: "showcasecomplete",
        state: "output-available",
        input: { summary: SETTLED_OUTCOME },
        output: { acknowledged: true },
      },
    ],
    metadata: {
      timing: { startedAt, finishedAt, steps: [{ startedAt, finishedAt }] },
      traceId: SHOWCASE_TRACE_ID,
    },
  } satisfies AgentUIMessage;
};
