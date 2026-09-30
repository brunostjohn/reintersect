import type { ConnectorAuthor, ConnectorComment } from "#schema/connectorEvents";
import { Array } from "effect";
import { extractReintersectLinks } from "#schema/reintersectLinks";
import { appUrl, shareUrl } from "#utils/appUrl";
import { optionalField } from "./authors";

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
