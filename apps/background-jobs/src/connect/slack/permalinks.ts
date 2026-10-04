import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";

const SLACK_TS_DOT = ".";

export interface SlackPermalinkOptions {
  readonly domain: string;
  readonly channelId: string;
  readonly ts: string;
  readonly threadTs: Option.Option<string>;
}

export const slackPermalink = ({ domain, channelId, ts, threadTs }: SlackPermalinkOptions) => {
  const base = `https://${domain}.slack.com/archives/${channelId}/p${ts.replace(SLACK_TS_DOT, "")}`;

  return Option.match(
    Option.filter(threadTs, (anchor) => anchor !== ts),
    {
      onNone: () => base,
      onSome: (anchor) =>
        `${base}?${new URLSearchParams({ thread_ts: anchor, cid: channelId }).toString()}`,
    },
  );
};

export const slackTeamDomain = Effect.fn("connect.slack.teamDomain")(function* (
  installationId: string,
) {
  const db = yield* PrismaService;

  const installation = yield* db.slackInstallation.findUnique({
    where: { id: installationId },
    select: { slackTeamDomain: true },
  });

  return pipe(
    Option.fromNullable(installation),
    Option.flatMap((row) => Option.fromNullable(row.slackTeamDomain)),
  );
});

export interface SlackMessageLinksOptions {
  readonly sourcePeerId: string;
  readonly targetPeerId: string;
  readonly channelId: string;
  readonly domain: Option.Option<string>;
  readonly rowIds: ReadonlyArray<string>;
}

export const loadSlackMessageLinks = Effect.fn("connect.slack.messageLinks")(function* ({
  sourcePeerId,
  targetPeerId,
  channelId,
  domain,
  rowIds,
}: SlackMessageLinksOptions) {
  const db = yield* PrismaService;

  const empty = HashMap.empty<string, string>();

  if (Option.isNone(domain) || !Array.isNonEmptyReadonlyArray(rowIds)) return empty;

  const teamDomain = domain.value;
  const sources = yield* db.connectReplica.findMany({
    where: {
      peerId: sourcePeerId,
      OR: [{ postId: { in: [...rowIds] } }, { commentId: { in: [...rowIds] } }],
      object: { retractedAt: null },
    },
    select: { objectId: true, postId: true, commentId: true },
  });
  const targets = yield* db.connectReplica.findMany({
    where: {
      peerId: targetPeerId,
      state: "live",
      slackTs: { not: null },
      objectId: { in: Array.map(sources, ({ objectId }) => objectId) },
    },
    select: { objectId: true, slackTs: true, slackAnchorTs: true },
  });

  const byObject = HashMap.fromIterable(
    Array.filterMap(targets, ({ objectId, slackTs, slackAnchorTs }) =>
      Option.map(Option.fromNullable(slackTs), (ts) => {
        const link = slackPermalink({
          domain: teamDomain,
          channelId,
          ts,
          threadTs: Option.fromNullable(slackAnchorTs),
        });

        return [objectId, link] as const;
      }),
    ),
  );

  return HashMap.fromIterable(
    Array.filterMap(sources, ({ objectId, postId, commentId }) =>
      Option.all([
        Option.orElse(Option.fromNullable(postId), () => Option.fromNullable(commentId)),
        HashMap.get(byObject, objectId),
      ]),
    ),
  );
});
