import type {
  HomeBriefCitation,
  HomeBriefEvent,
  HomeBriefPhrases,
  HomeBriefSection,
  HomeBriefSentence,
} from "@reintersect/effect/schema";
import type { HomeBriefGroup, HomeCircleRef, HomeCircles, HomeLine } from "./types";
import { m } from "@reintersect/copy/messages";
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

const HOME_BRIEF_PHRASES: HomeBriefPhrases = {
  agentFinished: m.activity_brief_agent_finished,
  agentChanges: m.activity_brief_agent_changes,
  agentFailed: m.activity_brief_agent_failed,
  decided: m.activity_brief_decided,
  decidedUnattributed: m.activity_brief_decided_unattributed,
  agreed: m.activity_brief_agreed,
  moved: m.activity_brief_moved,
  recap: m.activity_brief_recap,
  untitled: m.activity_brief_untitled,
  status: m.circle_chat_status_phase,
};

const SECTION_PHASES: Readonly<Record<HomeBriefSection, HomeLine["phase"]>> = {
  agents: null,
  decided: "decided",
  agreed: "agreed",
  moved: null,
};

export const homeLineFaces = (
  { subjectKind, participantIds }: Pick<HomeLine, "subjectKind" | "participantIds">,
  viewerId: string | undefined,
) =>
  subjectKind === "agentChat"
    ? Array.filter(participantIds, (memberId) => memberId !== viewerId)
    : participantIds;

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

const conversationHref = (circle: HomeCircleRef | null, postId: string) =>
  circle === null ? null : conversationPath({ postId, teamSlug: circle.slug });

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
    })),
    Match.tag("decided", ({ postId }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase: "decided" as const,
      href: conversationHref(circle, postId),
    })),
    Match.tag("agreed", ({ postId }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase: "agreed" as const,
      href: conversationHref(circle, postId),
    })),
    Match.tag("moved", ({ postId, phase }) => ({
      ...base,
      subjectKind: "conversation" as const,
      phase,
      href: conversationHref(circle, postId),
    })),
    Match.tag("recap", () => ({
      ...base,
      subjectKind: "call" as const,
      phase: null,
      href: null,
    })),
    Match.exhaustive,
  );
};

export const homeCirclesOf = (rows: ReadonlyArray<HomeCircleRef | null | undefined>): HomeCircles =>
  new Map(
    Array.filterMap(rows, (row) =>
      pipe(
        Option.fromNullable(row),
        Option.map(({ id, name, emoji, slug }) => [id, { id, name, emoji, slug }] as const),
      ),
    ),
  );
