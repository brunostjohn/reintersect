import type { HandedBranch } from "./codingWorkspaceTypes";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option } from "effect";
import { agentDocToMarkdown } from "#ai/agentDocToMarkdown";
import { CodingConversationContext } from "#ai/tools/coding/context";
import { CodingActionableError } from "#ai/tools/coding/errors";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");

const branchMention = (branch: string) =>
  new RegExp(`(?:^|[^\\w./-]|/tree/)${escapeRegExp(branch)}(?![\\w/-]|\\.\\w)`, "u");

interface PullRequestMentionsOptions {
  readonly fullName: string;
  readonly number: number;
}

const pullRequestMentions = ({ fullName, number }: PullRequestMentionsOptions) => [
  new RegExp(`#${number}(?!\\d)`, "u"),
  new RegExp(`\\b(?:PR|pull request)\\s*#?${number}(?!\\d)`, "iu"),
  new RegExp(`github\\.com/${escapeRegExp(fullName)}/pull/${number}(?!\\d)`, "iu"),
];

const notHanded = ({ branch, pullRequest }: HandedBranch) =>
  new CodingActionableError({
    code: "BRANCH_REJECTED",
    message: Option.match(pullRequest, {
      onNone: () =>
        `No one in this conversation named ${branch} in a message, so Reintersect won't continue it.`,
      onSome: ({ number }) =>
        `No one in this conversation named pull request #${number} or its branch ${branch} in a message, so Reintersect won't continue it.`,
    }),
    suggestedRecovery:
      "Ask the person whether you should continue it. Once they name the branch or pull request in a message, open the repository again with it.",
  });

interface AssertHandedByMemberOptions {
  readonly fullName: string;
  readonly handed: HandedBranch;
}

export const assertHandedByMember = Effect.fn("codingWorkspace.assertHandedByMember")(function* ({
  fullName,
  handed,
}: AssertHandedByMemberOptions) {
  const db = yield* PrismaService;
  const { conversationId } = yield* CodingConversationContext;

  const messages = yield* db.memberAgentConversationUserMessage.findMany({
    where: { conversationId },
    select: { content: true },
  });
  const mentions = [
    branchMention(handed.branch),
    ...Option.match(handed.pullRequest, {
      onNone: () => [],
      onSome: ({ number }) => pullRequestMentions({ fullName, number }),
    }),
  ];
  const named = Array.some(messages, ({ content }) => {
    const text = agentDocToMarkdown(content);

    return Array.some(mentions, (mention) => mention.test(text));
  });
  if (named) return;

  return yield* notHanded(handed);
});
