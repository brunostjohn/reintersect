import type { JSONContent } from "@tiptap/core";
import { getConversationPermalink } from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { DateTime, Effect, Option, pipe } from "effect";

export const CALL_EMAIL_SENDER = "Reintersect <hello@reintersect.com>";

interface CallConversationTitleOptions {
  aiGeneratedTitle: string | null;
  id: string;
  title: JSONContent;
}

export const callConversationTitle = Effect.fn("calls.conversationTitle")(function* ({
  aiGeneratedTitle,
  id,
  title,
}: CallConversationTitleOptions) {
  const text = yield* convertToPlainText("title", title).pipe(
    Effect.catchTag("ConvertToTextError", () =>
      Effect.logWarning("Call conversation title could not be converted", { postId: id }).pipe(
        Effect.as(""),
      ),
    ),
  );

  return text || aiGeneratedTitle?.trim() || "Untitled conversation";
});

interface CallDisplayTitleOptions {
  readonly title: string | null;
  readonly post: CallConversationTitleOptions;
}

export const callDisplayTitle = Effect.fn("calls.displayTitle")(function* ({
  title,
  post,
}: CallDisplayTitleOptions) {
  const own = title?.trim() ?? "";

  if (own.length > 0) return own;

  return yield* callConversationTitle(post);
});

interface CallPermalinkOptions {
  callId: string;
  postId: string;
  teamSlug: string;
}

export const callPermalink = ({ callId, postId, teamSlug }: CallPermalinkOptions) => {
  const url = new URL(getConversationPermalink({ origin: appUrl, postId, teamSlug }));

  url.searchParams.set("call", callId);
  return url.toString();
};

export const callJoinUrl = (shareToken: string) =>
  new URL(`/call/${encodeURIComponent(shareToken)}`, appUrl).toString();

interface FormatCallTimeOptions {
  at: Date;
  timeZone: string | null | undefined;
  zoneName?: "short" | "long";
}

export const formatCallTime = ({ at, timeZone, zoneName = "short" }: FormatCallTimeOptions) =>
  pipe(
    Option.fromNullable(timeZone),
    Option.flatMap((zone) => DateTime.makeZoned(at, { timeZone: zone })),
    Option.getOrElse(() => DateTime.unsafeMakeZoned(at, { timeZone: "UTC" })),
    DateTime.format({
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      timeZoneName: zoneName,
      locale: "en-US",
    }),
  );
