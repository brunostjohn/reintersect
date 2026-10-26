import type {
  ActivitySubjectKind,
  ConversationPhase,
  HomeBriefAgentKind,
  HomeBriefCitation,
  HomeBriefEvent,
  HomeBriefSection,
  HomeBriefSentence,
} from "@reintersect/effect/schema";
import {
  activityLinkPath,
  activitySubjectKey,
  agentConversationPath,
  conversationPath,
  encodeActivityLinkFocusOrNull,
  HOME_BRIEF_SECTIONS,
  HomeBriefSentencesSchema,
  renderHomeBriefLine,
} from "@reintersect/effect/schema";
import { Array, Match, Option, pipe, Schema } from "effect";
import { HOME_BRIEF_PHRASES } from "./homeBriefPhrases";

export interface HomeCircleRef {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
}

export type HomeCircles = ReadonlyMap<string, HomeCircleRef>;

export type HomeTarget =
  | { readonly kind: "activity"; readonly subjectKey: string }
  | {
      readonly kind: "conversation";
      readonly teamId: string;
      readonly postId: string;
      readonly replyId?: string;
    }
  | { readonly kind: "chatMessage"; readonly teamId: string; readonly messageId: string }
  | { readonly kind: "agent"; readonly conversationId: string };

export interface HomeLine {
  readonly id: string;
  readonly text: string;
  readonly sure: boolean;
  readonly subjectKind: ActivitySubjectKind;
  readonly phase: ConversationPhase | null;
  readonly circle: HomeCircleRef | null;
  readonly href: string | null;
  readonly target: HomeTarget | null;
  readonly agentKind: HomeBriefAgentKind | null;
  readonly participantIds: ReadonlyArray<string>;
  readonly messageCount: number;
  readonly messageIds: ReadonlyArray<string>;
}

export interface HomeBriefGroup {
  readonly section: HomeBriefSection;
  readonly lines: ReadonlyArray<HomeLine>;
}

export const homeLineFaces = (
  { subjectKind, participantIds }: Pick<HomeLine, "subjectKind" | "participantIds">,
  viewerId: string | undefined,
) =>
  subjectKind === "agentChat"
    ? Array.filter(participantIds, (memberId) => memberId !== viewerId)
    : participantIds;

const SECTION_PHASES: Readonly<Record<HomeBriefSection, ConversationPhase | null>> = {
  agents: null,
  decided: "decided",
  agreed: "agreed",
  moved: null,
};

const circleOf = (circles: HomeCircles, circleId: string | null) =>
  circleId === null ? null : (circles.get(circleId) ?? null);

export const activitySubjectHref = ({
  kind,
  id,
  focus,
}: Pick<HomeBriefCitation, "kind" | "id" | "focus">) =>
  activityLinkPath({
    subjectKey: activitySubjectKey(kind, id),
    focus: encodeActivityLinkFocusOrNull(focus),
    from: "home_brief",
  });

const activityTarget = ({ kind, id }: Pick<HomeBriefCitation, "kind" | "id">) => ({
  kind: "activity" as const,
  subjectKey: activitySubjectKey(kind, id),
});

const sentenceLine = (sentence: HomeBriefSentence, circles: HomeCircles): HomeLine => {
  const citation = Array.head(sentence.citations);

  return {
    id: sentence.id,
    text: sentence.text,
    sure: sentence.sure,
    subjectKind: Option.match(citation, {
      onNone: () => "conversation" as const,
      onSome: ({ kind }) => kind,
    }),
    phase: SECTION_PHASES[sentence.section],
    circle: pipe(
      citation,
      Option.map(({ circleId }) => circleOf(circles, circleId)),
      Option.getOrNull,
    ),
    href: pipe(citation, Option.map(activitySubjectHref), Option.getOrNull),
    target: pipe(citation, Option.map(activityTarget), Option.getOrNull),
    agentKind: sentence.agentKind,
    participantIds: sentence.participantIds,
    messageCount: sentence.messageCount,
    messageIds: sentence.messageIds,
  };
};

export const briefSentencesOf = (sentences: unknown) =>
  pipe(
    Schema.decodeUnknownOption(HomeBriefSentencesSchema)(sentences),
    Option.getOrElse((): ReadonlyArray<HomeBriefSentence> => []),
  );

export const briefGroupsOf = (
  sentences: ReadonlyArray<HomeBriefSentence>,
  circles: HomeCircles,
): ReadonlyArray<HomeBriefGroup> =>
  Array.filterMap(HOME_BRIEF_SECTIONS, (section) => {
    const lines = Array.filterMap(sentences, (sentence) =>
      sentence.section === section ? Option.some(sentenceLine(sentence, circles)) : Option.none(),
    );

    return Array.isNonEmptyReadonlyArray(lines) ? Option.some({ section, lines }) : Option.none();
  });

const conversationLink = (circle: HomeCircleRef | null, postId: string) =>
  circle === null
    ? { href: null, target: null }
    : {
        href: conversationPath({ postId, teamSlug: circle.slug }),
        target: { kind: "conversation" as const, teamId: circle.id, postId },
      };

export const sinceLineOf = (event: HomeBriefEvent, circles: HomeCircles): HomeLine => {
  const circle = circleOf(circles, event.circleId);
  const base = {
    id: event.id,
    text: renderHomeBriefLine(event, HOME_BRIEF_PHRASES),
    sure: true,
    circle,
    agentKind: event.agentKind,
    participantIds: event.participantIds,
    messageCount: event.messageCount,
    messageIds: event.messageIds,
  };

  return Match.value(event).pipe(
    Match.tag("agentRun", ({ conversationId }) => ({
      ...base,
      subjectKind: "agentChat" as const,
      phase: null,
      href: agentConversationPath({ conversationId }),
      target: { kind: "agent" as const, conversationId },
    })),
    Match.tag("decided", ({ postId }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase: "decided" as const,
      ...conversationLink(circle, postId),
    })),
    Match.tag("agreed", ({ postId }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase: "agreed" as const,
      ...conversationLink(circle, postId),
    })),
    Match.tag("moved", ({ postId, phase }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase,
      ...conversationLink(circle, postId),
    })),
    Match.tag("recap", () => ({
      ...base,
      subjectKind: "call" as const,
      phase: null,
      href: null,
      target: null,
    })),
    Match.exhaustive,
  );
};

interface CircleRow {
  readonly id: string;
  readonly name: string;
  readonly emoji: string;
  readonly slug: string;
}

export const homeCirclesOf = (rows: ReadonlyArray<CircleRow | null | undefined>): HomeCircles =>
  new Map(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.fromNullable(row),
        Option.map(({ id, name, emoji, slug }) => [id, { id, name, emoji, slug }] as const),
      ),
    ),
  );
