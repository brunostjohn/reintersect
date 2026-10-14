import type { ChatImportProvider } from "$lib/components/chatImport/types";
import type { CircleDraftChannel, CircleKind, DraftCircle } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";
import { draftChannelLabel } from "./channelKind";
import { circleDisplayName } from "./circleDraftGroup";

export const shownKind = ({ kind }: Pick<DraftCircle, "kind">): CircleKind => kind ?? "chat";

export const kindLabel = (kind: CircleKind) =>
  kind === "chat" ? m.chat_import_kind_chat() : m.chat_import_kind_posts();

const providerReason = (channel: CircleDraftChannel) =>
  Match.value(channel.kind).pipe(
    Match.when("forum", () =>
      Option.some(m.chat_import_kind_reason_forum({ channel: draftChannelLabel(channel) })),
    ),
    Match.when("announcement", () =>
      Option.some(m.chat_import_kind_reason_announcement({ channel: draftChannelLabel(channel) })),
    ),
    Match.when("media", () =>
      Option.some(m.chat_import_kind_reason_media({ channel: draftChannelLabel(channel) })),
    ),
    Match.orElse(() => Option.none<string>()),
  );

const channelReason = (channel: CircleDraftChannel, kind: CircleKind) => {
  const label = draftChannelLabel(channel);

  return Match.value(channel.kindSource ?? null).pipe(
    Match.when("provider", () => providerReason(channel)),
    Match.when("metadata", () =>
      Option.some(m.chat_import_kind_reason_restricted({ channel: label })),
    ),
    Match.when("shape", () =>
      Option.some(
        kind === "posts"
          ? m.chat_import_kind_reason_shape_posts({ channel: label })
          : m.chat_import_kind_reason_shape_chat({ channel: label }),
      ),
    ),
    Match.when("name", () => Option.some(m.chat_import_kind_reason_name({ channel: label }))),
    Match.when("model", () =>
      Option.some(
        kind === "posts"
          ? m.chat_import_kind_reason_model_posts({ channel: label })
          : m.chat_import_kind_reason_model_chat({ channel: label }),
      ),
    ),
    Match.when("fallback", () => Option.some(m.chat_import_kind_reason_fallback())),
    Match.orElse(() => Option.none<string>()),
  );
};

export const kindReason = (circle: DraftCircle): Option.Option<string> => {
  const kind = shownKind(circle);

  if (circle.existingTeamId !== null) {
    return Option.some(m.chat_import_kind_reason_existing({ circle: circleDisplayName(circle) }));
  }
  if (circle.notes === null || circle.notes.kind === null) return Option.none();
  if (circle.notes.kind !== kind) return Option.some(m.chat_import_kind_reason_changed());

  return pipe(
    Array.findFirst(circle.channels, ({ proposedKind }) => proposedKind === kind),
    Option.flatMap((channel) => channelReason(channel, kind)),
  );
};

export const kindHint = (circle: DraftCircle, provider: ChatImportProvider) => {
  if (shownKind(circle) === "chat") return m.chat_import_kind_chat_hint();

  return Array.every(circle.channels, ({ proposedKind }) => proposedKind === "posts")
    ? m.chat_import_kind_posts_hint()
    : m.chat_import_kind_posts_hint_threads({ provider });
};
