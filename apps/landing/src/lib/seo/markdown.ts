import type { FeatureSectionId } from "$lib/components/homepage/feature-types";
import type { ChapterDefinition } from "$lib/components/homepage/types";
import { CHAPTERS } from "$lib/components/homepage/chapters";
import { FEATURES } from "$lib/components/homepage/features";
import {
  HOMEPAGE_TITLE,
  HOMEPAGE_URL,
  ORGANIZATION_DESCRIPTION,
  SITE_NAME,
  SITE_URL,
} from "./index";

const HOMEPAGE_INTRODUCTION_TAIL =
  "Without standups, handoffs, and endless context dumping in prompts.";
const WAITLIST_STATUS = "We’re inviting teams gradually.";
const CLOSING_INVITATION =
  "Start with one real project and the people working on it. Join early and help shape what Reintersect becomes.";
const HERO_NARRATION =
  "A conversation, its Decision, and the completed agent work stay together in Reintersect.";
const SUPPORTING_TITLE = "The rest of Reintersect.";
const SUPPORTING_INTRODUCTION = "A few more things that didn’t fit above.";
const TESTIMONIAL_QUOTE =
  "We recently grew our team from 3 to 7. I used to spend half my day making sure everyone was on the same page. Once we moved to Reintersect, I got my full days back.";
const TESTIMONIAL_ATTRIBUTION = "Konstantin Wohlwend, Founder & CEO of Hexclave (YC S24).";
const FOOTER_LINE = "Made by humans, together. With unreasonable care.";
const CONTACT_EMAIL = "hello@reintersect.com";
const X_URL = "https://x.com/reintersect";
const LINKEDIN_URL = "https://linkedin.com/company/reintersect";
const MARKDOWN_URL = `${SITE_URL}/index.md`;

const joinBlocks = (blocks: readonly string[]) => `${blocks.join("\n\n")}\n`;

const narration = (subject: string, text: string) =>
  `Screen reader narration of the ${subject}: ${text}`;

const featureBlocks = (section: FeatureSectionId) =>
  FEATURES.filter((feature) => feature.section === section).flatMap((feature) => [
    `### ${feature.title}`,
    feature.summary,
    feature.detail,
  ]);

const chapterBlocks = (chapter: ChapterDefinition) => [
  `## ${chapter.title}`,
  chapter.introduction,
  narration(`${chapter.label} demonstration`, chapter.description),
  ...featureBlocks(chapter.id),
];

export const renderHomepageMarkdown = () =>
  joinBlocks([
    `# ${HOMEPAGE_TITLE}`,
    `${ORGANIZATION_DESCRIPTION} ${HOMEPAGE_INTRODUCTION_TAIL}`,
    `Get early access at <${HOMEPAGE_URL}>. ${WAITLIST_STATUS} ${CLOSING_INVITATION}`,
    `This file is the complete text of the Reintersect homepage, including the screen reader narration of the demonstrations that play on it. Those demonstrations are the core experience, so open <${HOMEPAGE_URL}> to watch them.`,
    narration("opening demonstration", HERO_NARRATION),
    ...CHAPTERS.flatMap(chapterBlocks),
    `## ${SUPPORTING_TITLE}`,
    SUPPORTING_INTRODUCTION,
    ...featureBlocks("supporting"),
    "## What a customer says",
    `> ${TESTIMONIAL_QUOTE}`,
    TESTIMONIAL_ATTRIBUTION,
    "## Contact",
    [`- Email: ${CONTACT_EMAIL}`, `- X: ${X_URL}`, `- LinkedIn: ${LINKEDIN_URL}`].join("\n"),
    FOOTER_LINE,
  ]);

export const renderLlmsTxt = () =>
  joinBlocks([
    `# ${SITE_NAME}`,
    `> ${ORGANIZATION_DESCRIPTION}`,
    "Reintersect is built for small teams building ambitious things. A team thinks something through in a conversation, resolves it into a Decision that records what was chosen and why, and gives that Decision to an agent that already has the context. Reintersect is pre-launch: teams join a waitlist on the homepage and are invited gradually.",
    "## Pages",
    [
      `- [Homepage](${HOMEPAGE_URL}): ${HOMEPAGE_TITLE}. The core experience, where the product plays as animated demonstrations, with every feature and the early access form.`,
      `- [Homepage as Markdown](${MARKDOWN_URL}): The complete text of that page, including each feature in full and the screen reader narration of every demonstration.`,
    ].join("\n"),
  ]);
