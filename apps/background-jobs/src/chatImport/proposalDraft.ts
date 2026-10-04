import type { CircleProposalDraft } from "@reintersect/chat-import/grouping";
import { CircleProposalDraftSchema } from "@reintersect/chat-import/grouping";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Option, ParseResult, pipe, Schema } from "effect";

export const emptyProposalDraft = (request: number): CircleProposalDraft => ({
  version: 1,
  request,
});

interface LoadProposalDraftOptions {
  readonly importId: string;
  readonly request: number;
}

export const loadProposalDraft = Effect.fn("chatImport.loadProposalDraft")(function* ({
  importId,
  request,
}: LoadProposalDraftOptions) {
  const db = yield* PrismaService;

  const stored = yield* db.chatImportPrivate.findUnique({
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

  if (Option.isNone(pending)) return Option.none<CircleProposalDraft>();

  return yield* Schema.decodeUnknown(CircleProposalDraftSchema)(pending.value).pipe(
    Effect.map(Option.some),
    Effect.catchTag("ParseError", (error) =>
      Effect.logWarning("Discarding an unreadable Slack circle proposal draft", {
        importId,
        request,
        paths: Array.map(ParseResult.ArrayFormatter.formatErrorSync(error), ({ path }) =>
          Array.join(Array.map(path, String), "."),
        ),
      }).pipe(Effect.as(Option.none<CircleProposalDraft>())),
    ),
  );
});

interface SaveProposalDraftOptions {
  readonly importId: string;
  readonly draft: CircleProposalDraft;
}

export const saveProposalDraft = Effect.fn("chatImport.saveProposalDraft")(function* ({
  importId,
  draft,
}: SaveProposalDraftOptions) {
  const db = yield* PrismaService;

  const proposalDraft = yield* Schema.encode(CircleProposalDraftSchema)(draft).pipe(Effect.orDie);
  const data = { proposalDraft, proposalDraftRequest: draft.request };

  yield* Effect.annotateCurrentSpan({
    "slack_import.id": importId,
    "slack_import.proposal.request": draft.request,
    "slack_import.proposal.draft_map": draft.map !== undefined,
    "slack_import.proposal.draft_naming": draft.naming !== undefined,
    "slack_import.proposal.draft_escalation": draft.escalation !== undefined,
  });
  yield* db.chatImportPrivate.upsert({
    where: { importId },
    create: { importId, ...data },
    update: data,
  });
});
