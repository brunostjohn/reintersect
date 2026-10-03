import type { SlackCircleProposalDraft } from "@reintersect/slack-export/grouping";
import { PrismaService } from "@reintersect/database";
import { SlackCircleProposalDraftSchema } from "@reintersect/slack-export/grouping";
import { Array, Effect, Option, ParseResult, pipe, Schema } from "effect";

export const emptyProposalDraft = (request: number): SlackCircleProposalDraft => ({
  version: 1,
  request,
});

interface LoadProposalDraftOptions {
  readonly importId: string;
  readonly request: number;
}

export const loadProposalDraft = Effect.fn("slackImport.loadProposalDraft")(function* ({
  importId,
  request,
}: LoadProposalDraftOptions) {
  const db = yield* PrismaService;

  const stored = yield* db.slackImportPrivate.findUnique({
    where: { importId },
    select: { proposalDraft: true, proposalDraftRequest: true },
  });
  const pending = pipe(
    Option.fromNullable(stored),
    Option.filter(({ proposalDraftRequest }) => proposalDraftRequest === request),
    Option.flatMap(({ proposalDraft }) => Option.fromNullable(proposalDraft)),
  );

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": request,
    "slack_import.proposal.draft_found": Option.isSome(pending),
  });

  if (Option.isNone(pending)) return Option.none<SlackCircleProposalDraft>();

  return yield* Schema.decodeUnknown(SlackCircleProposalDraftSchema)(pending.value).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ParseError", (error) =>
      Effect.logWarning("Discarding an unreadable Slack circle proposal draft", {
        importId,
        request,
        paths: Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), ({ path }) =>
          Array.join(Array.map(path, String), "."),
        ),
      }).pipe(Effect.as(Option.none<SlackCircleProposalDraft>())),
    ),
  );
});

interface SaveProposalDraftOptions {
  readonly importId: string;
  readonly draft: SlackCircleProposalDraft;
}

export const saveProposalDraft = Effect.fn("slackImport.saveProposalDraft")(function* ({
  importId,
  draft,
}: SaveProposalDraftOptions) {
  const db = yield* PrismaService;

  const proposalDraft = yield* Schema.encode(SlackCircleProposalDraftSchema)(draft).pipe(
    Effect.orDie,
  );
  const data = { proposalDraft, proposalDraftRequest: draft.request };

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": draft.request,
    "slack_import.proposal.draft_map": draft.map !== undefined,
    "slack_import.proposal.draft_naming": draft.naming !== undefined,
    "slack_import.proposal.draft_escalation": draft.escalation !== undefined,
  });
  yield* db.slackImportPrivate.upsert({
    where: { importId },
    create: { importId, ...data },
    update: data,
  });
});
