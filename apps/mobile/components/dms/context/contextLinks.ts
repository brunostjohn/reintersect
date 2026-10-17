import { parsePermalinkPath } from "@reintersect/effect/schema/permalinkUrls";
import { parsePermalinkHash } from "@reintersect/effect/schema/replyPermalink";
import { Option, pipe } from "effect";

const LOCAL_ORIGIN = "https://reintersect.invalid";

const parsed = (href: string) => Option.liftThrowable(() => new URL(href, LOCAL_ORIGIN))();

export const dmMessageInThread = (href: string, partnerId: string) =>
  pipe(
    parsed(href),
    Option.filter(({ pathname }) => {
      const target = parsePermalinkPath(pathname);

      return target?.kind === "person" && target.personId === partnerId;
    }),
    Option.flatMap(({ hash }) => {
      const target = parsePermalinkHash(hash);

      return target?.kind === "message" ? Option.some(target.messageId) : Option.none();
    }),
    Option.getOrNull,
  );
