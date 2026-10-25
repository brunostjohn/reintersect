import type { ConnectorAuthor, ConnectorComment } from "#schema/connectorEvents";
import { Array, HashSet, Option } from "effect";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { optionalField } from "./authors";

const LINE_BREAK = /\r?\n/u;

export interface ConnectorCommentOptions {
  readonly author: ConnectorAuthor;
  readonly body: string;
  readonly bot?: boolean;
  readonly botName?: string | null;
  readonly createdAt: string;
  readonly id?: string | null;
}

export const connectorComment = ({
  author,
  body,
  bot,
  botName,
  createdAt,
  id,
}: ConnectorCommentOptions): ConnectorComment => {
  const links = extractReintersectLinks({ origin: appUrl, shareOrigin: shareUrl, texts: [body] });

  return {
    author,
    body,
    createdAt,
    ...optionalField("id", id),
    ...(bot === true ? { bot: true, ...optionalField("botName", botName) } : {}),
    ...(Array.isEmptyReadonlyArray(links) ? {} : { links }),
  };
};

export const connectorBodyLinks = (texts: ReadonlyArray<string>) =>
  extractReintersectLinks({ origin: appUrl, shareOrigin: shareUrl, texts });

export interface ConnectorAddedTextOptions {
  readonly current: string;
  readonly previous: string;
}

export const connectorAddedText = ({ current, previous }: ConnectorAddedTextOptions) => {
  const previousLines = HashSet.fromIterable(
    Array.map(previous.split(LINE_BREAK), (line) => line.trim()),
  );
  const added = Array.filter(current.split(LINE_BREAK), (line) => {
    const trimmed = line.trim();

    return trimmed.length > 0 && !HashSet.has(previousLines, trimmed);
  });

  return Option.liftPredicate(Array.join(added, "\n"), (text) => text.length > 0);
};
