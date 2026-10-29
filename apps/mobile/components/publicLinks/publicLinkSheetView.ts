import type { PublicLinkFreshness, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { PublicLinkState } from "@/hooks/publicLinks/usePublicLink";
import type { PublicLinkShareEventProperties } from "@/lib/analytics";
import type { PublicLinkAccess } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";
import { calendarDate, clockTime } from "@/lib/calendarTime";

const AS_OF: PublicLinkFreshness = { tag: "asOf" };

interface AccessCopyOptions {
  readonly source: PublicLinkSource;
  readonly access: Exclude<PublicLinkAccess, "loading">;
  readonly includeReplies: boolean;
  readonly includePeople: boolean;
  readonly disabled: boolean;
}

interface SheetViewOptions {
  readonly store: PublicLinkState;
  readonly source: PublicLinkSource;
}

interface ConfirmMessageOptions {
  readonly includeReplies: boolean;
  readonly confirmReplies: boolean | null;
}

interface FooterLineOptions {
  readonly sharerName: string | null;
  readonly freshness: PublicLinkFreshness | null;
  readonly snapshotAt: number;
}

const kindCopy = ({ source, includeReplies, includePeople }: AccessCopyOptions) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: () => ({
        title: m.public_links_dialog_title_post(),
        onHint: includeReplies
          ? m.public_links_dialog_on_hint_post_replies()
          : m.public_links_dialog_on_hint_post(),
      }),
      decision: () => ({
        title: m.public_links_dialog_title_decision(),
        onHint: m.public_links_dialog_on_hint_decision(),
      }),
      agentChat: () => ({
        title: m.public_links_dialog_title_chat(),
        onHint: m.public_links_dialog_on_hint_chat(),
      }),
      passport: () => ({
        title: m.public_links_dialog_title_passport(),
        onHint: includePeople
          ? m.public_links_dialog_on_hint_passport_people()
          : m.public_links_dialog_on_hint_passport(),
      }),
      chatMessage: () => ({
        title: m.public_links_dialog_title_message(),
        onHint: m.public_links_dialog_on_hint_message(),
      }),
      chatConversation: () => ({
        title: m.public_links_dialog_title_post(),
        onHint: m.public_links_dialog_on_hint_conversation(),
      }),
      story: () => ({
        title: m.public_links_dialog_title_story(),
        onHint: m.public_links_dialog_on_hint_story(),
      }),
    }),
  );

const accessCopy = (options: AccessCopyOptions) => {
  const { title, onHint } = kindCopy(options);

  if (options.access === "failed") {
    return {
      title,
      accessTitle: m.public_links_dialog_load_failed(),
      accessHint: m.common_feedback_check_connection_then_try_again(),
    };
  }

  if (options.access === "on")
    return { title, accessTitle: m.public_links_dialog_on_title(), accessHint: onHint };

  if (options.disabled) {
    return {
      title,
      accessTitle: m.public_links_dialog_disabled_title(),
      accessHint: m.public_links_dialog_disabled_hint(),
    };
  }

  return {
    title,
    accessTitle: m.public_links_dialog_off_title(),
    accessHint: m.public_links_dialog_off_hint(),
  };
};

const accessOf = (failed: boolean, url: string | null) => {
  if (failed) return "failed";

  return url === null ? "off" : "on";
};

export const confirmMessageOf = ({ includeReplies, confirmReplies }: ConfirmMessageOptions) => {
  if (confirmReplies === null) return null;
  if (confirmReplies === includeReplies) return m.public_links_confirm_update();

  return confirmReplies
    ? m.public_links_confirm_replies_on()
    : m.public_links_confirm_replies_off();
};

const footerLine = ({ sharerName, freshness, snapshotAt }: FooterLineOptions) => {
  const time = m.mobile_time_calendar_date_at({
    date: calendarDate(snapshotAt),
    time: clockTime(snapshotAt),
  });
  const line = Match.value(freshness ?? AS_OF).pipe(
    Match.discriminatorsExhaustive("tag")({
      asOf: () => m.public_links_dialog_as_of({ time }),
      newReplies: ({ count }) => m.public_links_dialog_new_replies({ count, time }),
      newMessages: ({ count }) => m.public_links_dialog_new_messages({ count, time }),
      newThings: ({ count }) => m.public_links_dialog_new_on_map({ count, time }),
      newVersion: () => m.public_links_dialog_new_version({ time }),
      movedOn: () => m.public_links_dialog_moved_on({ time }),
      edited: () => m.public_links_dialog_edited({ time }),
    }),
  );

  return sharerName === null
    ? line
    : [m.public_links_dialog_shared_by({ name: sharerName }), line].join(" · ");
};

export const sheetView = ({ store, source }: SheetViewOptions) => {
  const failed = store.loadFailed;
  const loading = !(store.ready || failed);
  const disabled = store.ready && !store.workspaceEnabled;
  const url = failed || disabled ? null : store.url;
  const shared = url === null ? undefined : store.link;
  const managed = shared !== undefined && store.shareable;
  const settled = accessOf(failed, url);
  const access: PublicLinkAccess = loading ? "loading" : settled;

  return {
    ...accessCopy({
      source,
      access: settled,
      includeReplies: shared?.includeReplies === true,
      includePeople: shared?.includePeople === true,
      disabled,
    }),
    access,
    loading,
    shared,
    share:
      url === null || shared === undefined
        ? null
        : {
            url,
            event: {
              link_kind: source.kind,
              target_link_id: shared.id,
              link_surface: "dialog",
            } satisfies PublicLinkShareEventProperties,
          },
    footer: managed
      ? footerLine({
          sharerName: store.sharerName,
          freshness: store.freshness,
          snapshotAt: shared.snapshotAt,
        })
      : null,
    showReplies: source.kind === "post" && store.ready && store.shareable && !failed,
    showStop: !loading && url !== null && store.shareable,
    showCreate: !(loading || failed) && url === null && store.shareable,
    showRetry: failed,
  };
};
