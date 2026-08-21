import type { McpPrincipal } from "#mcp/types";
import { PrismaService } from "@reintersect/database";
import { Clock, Duration, Effect, Option } from "effect";
import { DbError } from "#errors/index";

export const MCP_ACTIVITY_THROTTLE = Duration.minutes(5);

const CLIENT_LABEL_MAX_LENGTH = 128;

const clientLabel = (value: string | null) =>
  Option.fromNullable(value).pipe(
    Option.map((raw) => raw.trim().slice(0, CLIENT_LABEL_MAX_LENGTH)),
    Option.filter((label) => label.length > 0),
    Option.getOrUndefined,
  );

export const recordActivity = Effect.fn("mcp.recordActivity")(function* (principal: McpPrincipal) {
  const db = yield* PrismaService;
  const now = new Date(yield* Clock.currentTimeMillis);
  const staleBefore = new Date(now.getTime() - Duration.toMillis(MCP_ACTIVITY_THROTTLE));

  yield* db.mcpWorkspaceSelection
    .updateMany({
      where: {
        userId: principal.userId,
        clientId: principal.clientId,
        OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: staleBefore } }],
      },
      data: {
        lastUsedAt: now,
        clientName: clientLabel(principal.clientName),
        clientVersion: clientLabel(principal.clientVersion),
      },
    })
    .pipe(
      Effect.mapError(
        (originalError) =>
          new DbError({ message: "Failed to record MCP client activity", originalError }),
      ),
    );
});
