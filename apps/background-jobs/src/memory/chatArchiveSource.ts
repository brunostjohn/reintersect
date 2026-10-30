import type { MemoryMessageIdentity } from "@reintersect/agent-memory";
import type { ChatImportProvider } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { appUrl } from "@reintersect/effect/utils";
import { Effect, Option, Schema } from "effect";
import { loadSlackWindowMessages, type SlackMemoryWindow } from "#memory/chatArchiveWindow";
import { buildRawChatMemorySource } from "#memory/rawChatSource";
import { UNNAMED_WORKSPACE } from "#memory/scopes";

export class SlackMemoryCircleRemovedError extends Schema.TaggedError<SlackMemoryCircleRemovedError>()(
  "SlackMemoryCircleRemovedError",
  {
    message: Schema.String,
    teamId: Schema.String,
  },
) {}

interface ChatWindowRefOptions {
  readonly provider: ChatImportProvider;
  readonly window: SlackMemoryWindow;
}

export const chatWindowRef = ({ provider, window }: ChatWindowRefOptions) =>
  window.part === 0
    ? `${provider}:${window.sourceChannelId}:${window.day}`
    : `${provider}:${window.sourceChannelId}:${window.day}:${window.part}`;

export interface ChatArchiveMemorySourceOptions {
  readonly currentDate: string;
  readonly importId: string;
  readonly organizationId: string;
  readonly provider: ChatImportProvider;
  readonly window: SlackMemoryWindow;
}

export const buildChatArchiveMemorySource = Effect.fn("memory.chatArchiveSource")(function* ({
  currentDate,
  importId,
  organizationId,
  provider,
  window,
}: ChatArchiveMemorySourceOptions) {
  const db = yield* PrismaService;

  const team = yield* db.team
    .findUnique({
      where: { id: window.teamId },
      select: { name: true, slug: true, visibility: true, org: { select: { name: true } } },
    })
    .pipe(
      Effect.map(Option.fromNullable),
      Effect.flatMap(
        Option.match({
          onNone: () =>
            Effect.fail(
              new SlackMemoryCircleRemovedError({
                message: "The circle this chat window was imported into no longer exists.",
                teamId: window.teamId,
              }),
            ),
          onSome: Effect.succeed,
        }),
      ),
    );
  const messages = yield* loadSlackWindowMessages({ importId, window });
  const privateCircle = team.visibility === "private";
  const externalUrl = new URL(`/circles/${team.slug}/${provider}`, appUrl).toString();
  const built = yield* buildRawChatMemorySource({
    circle: {
      teamId: window.teamId,
      name: team.name,
      workspaceName: team.org.name || UNNAMED_WORKSPACE,
    },
    currentDate,
    organizationId,
    privateSource: window.privateSource || privateCircle,
    circleScopeOnly: privateCircle,
    messages,
    identityFor: ({ handle, messageId, authorMemberId }): MemoryMessageIdentity => ({
      handle,
      kind: "connector",
      authorMemberId,
      externalRef: chatWindowRef({ provider, window }),
      eventId: messageId,
      externalUrl,
    }),
  });

  return { source: built.source, truncated: built.truncated, windowChars: built.windowChars };
});
