import type {
  CircleAgentContext,
  CircleAgentRosterMember,
  UnpromptedHintSource,
  UnpromptedOverlapSide,
  UnpromptedTurnMaterial,
} from "./contextTypes";
import { serializeAgentMention } from "@reintersect/tiptap/isomorphic";
import { Array, Option } from "effect";
import { promptContextValue } from "#ai/prompts/index";
import { notepadSections } from "#circleAgent/notepad/promptMaterial";
import { UnpromptedOriginMaterial } from "./contextTypes";
import { memberTimeZone } from "./localTime";
import { fence, SECTION_SEPARATOR } from "./promptMaterial";
import { CIRCLE_AGENT_MATERIAL_TAGS } from "./promptSections";

type NotepadMaterialContext = Pick<CircleAgentContext, "notepad" | "conversation" | "speaker">;

export const notepadMaterialSections = ({
  notepad,
  conversation,
  speaker,
}: NotepadMaterialContext) =>
  notepadSections({
    notepad,
    circleId: conversation.circle.id,
    postId: Option.some(conversation.postId),
    zone: memberTimeZone(Option.getOrNull(Option.flatMapNullable(speaker, (s) => s.timeZone))),
  });

const personLine = ({ memberId, name }: CircleAgentRosterMember) =>
  `- ${promptContextValue(name)} ${serializeAgentMention({ itemType: "person", id: memberId, label: name }) ?? ""}`;

const peopleLines = (mentionable: ReadonlyArray<CircleAgentRosterMember>) =>
  Array.match(mentionable, {
    onEmpty: () => ["Nobody to bring in by name."],
    onNonEmpty: (people) => ["People you may bring in:", ...Array.map(people, personLine)],
  });

const sourceLines = (citations: ReadonlyArray<string>) =>
  Array.match(citations, {
    onEmpty: () => [],
    onNonEmpty: (links) => [["Sources:", ...Array.map(links, (link) => `- ${link}`)].join("\n")],
  });

const sideLines = (label: string, side: UnpromptedOverlapSide) =>
  [
    `${label}: ${promptContextValue(side.title)} in ${promptContextValue(side.circleName)} (${side.permalink})`,
    ...Option.toArray(side.brief),
  ].join("\n\n");

interface OriginSectionOptions {
  readonly heading: string;
  readonly intro: string;
  readonly tag: string;
  readonly body: string;
}

const section = ({ heading, intro, tag, body }: OriginSectionOptions) =>
  `## ${heading}\n\n${intro}\n\n${fence(tag, body)}`;

const hintSourceLine = ({ label, link }: UnpromptedHintSource) =>
  Option.match(link, {
    onNone: () => `- ${label}`,
    onSome: (href) => `- ${label} (${href})`,
  });

export const hintSection = ({ hint }: Pick<UnpromptedTurnMaterial, "hint">) =>
  Option.map(hint, ({ answer, sources }) =>
    section({
      heading: "Hint",
      intro:
        "The quiet hint Reintersect already showed under the question, word for word, and the sources it cited.",
      tag: CIRCLE_AGENT_MATERIAL_TAGS.hint,
      body: [
        answer,
        ...Array.match(sources, {
          onEmpty: () => [],
          onNonEmpty: (cited) => [["Sources:", ...Array.map(cited, hintSourceLine)].join("\n")],
        }),
      ].join(SECTION_SEPARATOR),
    }),
  );

export const originSections = ({ origin, citations, mentionable }: UnpromptedTurnMaterial) =>
  UnpromptedOriginMaterial.$match(origin, {
    Reason: ({ brief }) =>
      section({
        heading: "Why you're looking",
        intro:
          "What made you look at this conversation, who you may bring in and the sources you may cite.",
        tag: CIRCLE_AGENT_MATERIAL_TAGS.reason,
        body: [brief, peopleLines(mentionable).join("\n"), ...sourceLines(citations)].join(
          SECTION_SEPARATOR,
        ),
      }),
    Overlap: ({ brief, home, other }) =>
      section({
        heading: "The overlap",
        intro:
          "Two conversations in different circles that look like the same work, and the people driving them.",
        tag: CIRCLE_AGENT_MATERIAL_TAGS.overlap,
        body: [
          brief,
          sideLines("Here", home),
          sideLines("Elsewhere", other),
          peopleLines(mentionable).join("\n"),
          ...sourceLines(citations),
        ].join(SECTION_SEPARATOR),
      }),
    Routine: ({ title, instruction, plannedAt }) =>
      section({
        heading: "Routine",
        intro: "A routine someone in this circle set up, due now.",
        tag: CIRCLE_AGENT_MATERIAL_TAGS.routine,
        body: [
          `Title: ${promptContextValue(title)}`,
          `Due at: ${plannedAt.toISOString()}`,
          `Brief: ${instruction}`,
        ].join("\n"),
      }),
    Watch: ({ topic, description, hits }) =>
      section({
        heading: "Watch",
        intro: "A watch someone in this circle set up, and the conversations that matched it.",
        tag: CIRCLE_AGENT_MATERIAL_TAGS.watch,
        body: [
          `Topic: ${promptContextValue(topic)}`,
          `Looking for: ${description}`,
          "Matches:",
          ...Array.map(
            hits,
            ({ title, permalink }) => `- [${promptContextValue(title)}](${permalink})`,
          ),
        ].join("\n"),
      }),
  });
