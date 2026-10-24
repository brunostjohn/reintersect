import type { ActorSource, ActorUser } from "$lib/identity/actorIdentity";
import type {
  CardMemberSource,
  CardSource,
  CitedSource,
  MemberSource,
  MessageSource,
  RowContext,
  StatusChangeSource,
} from "./rowSources";
import type {
  ChatAuthor,
  CitedMessage,
  ConversationLabel,
  FilingState,
  StatusChip,
  StatusSetter,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { CircleStatusIconSchema, conversationPath } from "@reintersect/effect/schema";
import { Array, Match, Option, pipe, Schema, String } from "effect";
import { actorIdentity } from "$lib/identity/actorIdentity";
import { contentText } from "./rowContent";

interface AuthorOptions {
  readonly actor: ActorSource | null | undefined;
  readonly fallbackId: string;
  readonly viewerId: string;
}

interface MemberAuthorOptions {
  readonly memberId: string;
  readonly viewerId: string;
}

interface PeopleOptions {
  readonly members: ReadonlyArray<CardMemberSource>;
  readonly keep: (member: CardMemberSource) => boolean;
  readonly viewerId: string;
}

export interface LabelOptions extends RowContext {
  readonly card: CardSource;
  readonly waitingOn: ReadonlyArray<ChatAuthor>;
  readonly latest: StatusChangeSource | undefined;
}

const shortNameOf = (name: string, user: ActorUser | null | undefined) =>
  pipe(
    Option.fromNullable(user?.firstName),
    Option.map(String.trim),
    Option.filter(String.isNonEmpty),
    Option.getOrElse(() => Array.headNonEmpty(String.split(String.trim(name), " "))),
  );

export const chatAuthor = ({ actor, fallbackId, viewerId }: AuthorOptions): ChatAuthor => {
  const identity = actorIdentity(actor, { fallbackId });
  const name = identity.name ?? m.common_labels_member();

  return {
    actorId: identity.id,
    name,
    shortName: shortNameOf(name, actor?.member?.user),
    identity,
    isViewer: identity.id === viewerId || actor?.member?.id === viewerId,
  };
};

export const memberAuthor = (
  member: MemberSource | null | undefined,
  { memberId, viewerId }: MemberAuthorOptions,
) =>
  chatAuthor({
    actor: member == null ? null : { id: member.id, kind: "member", member },
    fallbackId: memberId,
    viewerId,
  });

export const citedMessage = (source: CitedSource, viewerId: string): CitedMessage => ({
  messageId: source.id,
  author: chatAuthor({ actor: source.author, fallbackId: source.authorId, viewerId }),
  snippet: contentText(source.content),
  at: source.createdAt,
});

const activeLabel = (status: CardSource["circleStatus"]) =>
  status?.state === "active" ? status.label : null;

const decodeStatusIcon = Schema.decodeUnknownOption(CircleStatusIconSchema);

const activeIcon = (status: CardSource["circleStatus"]) =>
  pipe(
    Option.fromNullable(status),
    Option.filter(({ state }) => state === "active"),
    Option.flatMap(({ icon }) => decodeStatusIcon(icon)),
    Option.getOrNull,
  );

interface SetterOptions {
  readonly card: CardSource;
  readonly latest: StatusChangeSource | undefined;
  readonly viewerId: string;
}

const statusSetter = ({ card, latest, viewerId }: SetterOptions) =>
  Match.value(card.phaseSource).pipe(
    Match.when("machine", (): StatusSetter => ({ kind: "machine", cause: latest?.cause ?? null })),
    Match.orElse(
      (): StatusSetter => ({
        kind: "person",
        author: pipe(
          Option.fromNullable(latest?.actorMember),
          Option.map((member) => memberAuthor(member, { memberId: member.id, viewerId })),
          Option.getOrNull,
        ),
      }),
    ),
  );

export const statusChip = ({ card, waitingOn, latest, viewerId }: LabelOptions): StatusChip => {
  const current = latest?.toPhase === card.phase ? latest : undefined;

  return {
    phase: card.phase,
    engaged: card.engaged,
    circleStatusId: card.circleStatusId,
    label: activeLabel(card.circleStatus),
    icon: activeIcon(card.circleStatus),
    waitingOn,
    waitingOnRoom:
      card.phase === "waiting" && waitingOn.length === 0 && card.waitingOnRoom === true,
    setBy: statusSetter({ card, latest: current, viewerId }),
    why: pipe(
      Option.fromNullable(current?.whyMessage),
      Option.map((why) => citedMessage(why, viewerId)),
      Option.getOrNull,
    ),
    changedAt: card.phaseChangedAt,
  };
};

export const conversationTitle = (title: string | null | undefined) =>
  pipe(
    Option.fromNullable(title),
    Option.filter((value) => String.isNonEmpty(String.trim(value))),
    Option.getOrElse(() => m.circle_chat_machine_untitled()),
  );

export const conversationLabel = (options: LabelOptions): ConversationLabel => ({
  conversationId: options.card.id,
  title: conversationTitle(options.card.titleText),
  titleSource: options.card.titleSource,
  status: statusChip(options),
  href: conversationPath({ postId: options.card.id, teamSlug: options.teamSlug }),
});

const unfiledState = (filing: MessageSource["filing"]) =>
  Match.value(filing).pipe(
    Match.when("pending", (): FilingState => ({ kind: "pending" })),
    Match.when("machine", (): FilingState => ({ kind: "smallTalk" })),
    Match.orElse((): FilingState => ({ kind: "unfiled" })),
  );

const filedState = (filing: MessageSource["filing"], conversationId: string) =>
  Match.value(filing).pipe(
    Match.when("explicit", (): FilingState => ({ kind: "explicit", conversationId })),
    Match.when("corrected", (): FilingState => ({ kind: "corrected", conversationId })),
    Match.orElse((): FilingState => ({ kind: "filed", conversationId, provisional: false })),
  );

export const filingState = ({ filing, postId }: Pick<MessageSource, "filing" | "postId">) =>
  Option.match(Option.fromNullable(postId), {
    onNone: () => unfiledState(filing),
    onSome: (conversationId) => filedState(filing, conversationId),
  });

export const membersWhere = ({ members, keep, viewerId }: PeopleOptions) =>
  Array.filterMap(members, (member) =>
    keep(member)
      ? Option.some(memberAuthor(member.member, { memberId: member.memberId, viewerId }))
      : Option.none(),
  );
