import type {
  BriefLine,
  CallEvidence,
  DecisionEvidence,
  DetectionAct,
  DetectionSubject,
  ReopensAnswer,
} from "./types.ts";
import { probablyNamed } from "@reintersect/effect/calls";
import {
  getChatMessagePermalink,
  getConversationPermalink,
  NOTE_TEXT_MAX_LENGTH,
} from "@reintersect/effect/schema";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Duration, Option, String } from "effect";
import { SceneCandidate, StuckEvidence } from "./types.ts";

export const BRIEF_EXCERPT_CHARS = 280;

export const BRIEF_ELLIPSIS = "…";

const MINUTES_BEFORE_HOURS = 120;

export const excerpt = (text: string, max = BRIEF_EXCERPT_CHARS) => {
  const line = String.trim(text.replaceAll(/\s+/g, " "));

  return line.length > max ? `${String.trimEnd(line.slice(0, max))}${BRIEF_ELLIPSIS}` : line;
};

export const cited = (text: string, citation: Option.Option<string>): BriefLine => ({
  text: Option.match(citation, { onNone: () => text, onSome: (url) => `${text} (${url})` }),
  citation,
  required: false,
});

export const kept = (line: BriefLine): BriefLine => ({ ...line, required: true });

export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

const daysSince = (sinceMs: number, nowMs: number) =>
  Math.max(1, Math.floor(Duration.toDays(Duration.millis(nowMs - sinceMs))));

const ageText = (sinceMs: number, nowMs: number) => {
  const minutes = Math.max(1, Math.round(Duration.toMinutes(Duration.millis(nowMs - sinceMs))));

  return minutes < MINUTES_BEFORE_HOURS
    ? `${minutes} minutes`
    : `${Math.round(minutes / 60)} hours`;
};

export const decisionLine = ({
  title,
  circle,
  decidedAtMs,
  summary,
  permalink,
}: DecisionEvidence) =>
  cited(
    `Evidence: the Decision "${excerpt(title)}" in ${circle.name}, decided ${isoDay(decidedAtMs)}, says: ${excerpt(summary)}`,
    Option.some(permalink),
  );

const callSpeaker = ({ speakerName, speakerProbable }: CallEvidence) =>
  Option.match(speakerName, {
    onNone: () => "someone",
    onSome: (name) => probablyNamed(name, speakerProbable),
  });

export const callLine = (evidence: CallEvidence) =>
  cited(
    `Evidence: on the call "${excerpt(evidence.title)}", ${callSpeaker(evidence)} said "${excerpt(evidence.text)}"`,
    Option.some(evidence.permalink),
  );

export interface SceneLinesOptions {
  readonly act: DetectionAct;
  readonly subject: DetectionSubject;
  readonly scene: SceneCandidate;
  readonly reopens: Option.Option<ReopensAnswer>;
  readonly nowMs: number;
}

const askedAge = ({ subject, nowMs }: SceneLinesOptions) =>
  Option.match(subject.anchor, {
    onNone: () => "a while",
    onSome: ({ message }) => ageText(Date.parse(message.createdAt), nowMs),
  });

const reopensReason = (reopens: Option.Option<ReopensAnswer>) =>
  Option.match(reopens, {
    onNone: () => "This message may reopen a Decision the team already made.",
    onSome: ({ relation, evidence }) =>
      `This message may ${relation === "contradicts" ? "contradict" : "reopen"} a Decision the team already made. The words that show it: "${excerpt(evidence)}".`,
  });

const whyNow = (options: SceneLinesOptions) =>
  SceneCandidate.$match(options.scene, {
    reopens: () => reopensReason(options.reopens),
    who_knows: () =>
      options.act === "incident"
        ? "Someone reported a problem here, and these people have worked on something close to it."
        : `This question has had no answer for ${askedAge(options)}, and these people have worked on something close to it.`,
    triage: () => "Someone reported a problem here and nobody has picked it up yet.",
    call_recall: () => "This came up on a call, and nobody here has mentioned that yet.",
    follow_up: () => "The notepad has an open follow-up for this conversation.",
    stuck: ({ stuck }) =>
      StuckEvidence.$match(stuck, {
        Agreed: ({ sinceMs }) =>
          `This conversation sounded agreed ${daysSince(sinceMs, options.nowMs)} days ago, and nobody has made it a Decision.`,
        Waiting: ({ sinceMs }) =>
          `This conversation has waited on someone for ${daysSince(sinceMs, options.nowMs)} days with no reply.`,
      }),
  });

const stuckLines = (subject: DetectionSubject, stuck: StuckEvidence) =>
  StuckEvidence.$match(stuck, {
    Agreed: ({ statement, messageId }) =>
      Array.map(Option.toArray(statement), (said) =>
        cited(
          `Evidence: what sounded agreed was "${excerpt(said)}"`,
          Option.map(messageId, (id) =>
            getChatMessagePermalink({
              origin: appUrl,
              teamSlug: subject.circle.slug,
              messageId: id,
            }),
          ),
        ),
      ),
    Waiting: ({ sinceMs }) => [
      cited(`Evidence: it has waited on a reply since ${isoDay(sinceMs)}`, Option.none()),
    ],
  });

const evidenceLines = ({ subject, scene }: SceneLinesOptions) =>
  SceneCandidate.$match(scene, {
    reopens: ({ decisions }) => Array.map(decisions, decisionLine),
    who_knows: () => Array.empty<BriefLine>(),
    triage: () => Array.empty<BriefLine>(),
    call_recall: ({ segment }) => [callLine(segment)],
    follow_up: ({ text }) => [
      cited(
        `Evidence: the notepad follow-up reads "${excerpt(text, NOTE_TEXT_MAX_LENGTH)}"`,
        Option.none(),
      ),
    ],
    stuck: ({ stuck }) => stuckLines(subject, stuck),
  });

export const sceneLines = (options: SceneLinesOptions) => {
  const { subject } = options;
  const conversation = getConversationPermalink({
    origin: appUrl,
    teamSlug: subject.circle.slug,
    postId: subject.postId,
  });
  const anchor = Option.match(subject.anchor, {
    onNone: () => Array.empty<BriefLine>(),
    onSome: ({ authorName, message }) => [
      kept(
        cited(
          `Message: ${authorName} said "${excerpt(message.text)}"`,
          Option.some(subject.permalink),
        ),
      ),
    ],
  });
  const evidence = Array.map(evidenceLines(options), (line, index) =>
    index === 0 ? kept(line) : line,
  );

  return [
    kept(cited(`Why now: ${whyNow(options)}`, Option.none())),
    kept(
      cited(
        `Conversation: "${excerpt(subject.title)}" in ${subject.circle.name}`,
        Option.some(conversation),
      ),
    ),
    ...anchor,
    ...evidence,
  ];
};
