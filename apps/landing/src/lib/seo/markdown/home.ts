import {
  BENTO_COPY,
  FAQ_COPY,
  HERO_COPY,
  PILE_COPY,
  SCENE_COPY,
  SCENE_LABELS,
  TESTIMONIAL_COPY,
} from "$lib/copy/home";
import { SITE_META } from "$lib/copy/site";
import { HOME_PAGE, segmentMarkdown } from "$lib/seo";
import {
  BACKERS_BLOCK,
  CLOSE_BLOCKS,
  FOOTER_BLOCKS,
  joinBlocks,
  linkList,
  PRIMARY_LINK,
  TALK_LINK,
} from "./blocks";

type SceneLabelId = keyof typeof SCENE_LABELS;

type StorySceneId = keyof typeof SCENE_COPY;

const narration = (scene: SceneLabelId, text: string) =>
  `Screen reader narration of the ${SCENE_LABELS[scene]} demo: ${text}`;

const sceneBlocks = (scene: StorySceneId) => {
  const copy = SCENE_COPY[scene];
  return [`## ${copy.heading}`, copy.line, narration(scene, copy.narration)];
};

const HERO_BLOCKS = [
  `## ${HERO_COPY.headline}`,
  HERO_COPY.subtitle,
  linkList([PRIMARY_LINK, TALK_LINK]),
  BACKERS_BLOCK,
  narration("hero", HERO_COPY.narration),
];

const PILE_BLOCKS = [
  `## ${PILE_COPY.heading}`,
  segmentMarkdown(PILE_COPY.line, HOME_PAGE.path),
  `Screen reader description of the pile: ${PILE_COPY.narration}`,
];

const STORY_BLOCKS = [
  ...sceneBlocks("knows"),
  SCENE_COPY.knows.slackLine,
  `${SCENE_COPY.knows.slackFootnote} <${SCENE_COPY.knows.slackSourceHref}>`,
  ...sceneBlocks("waiting"),
  ...sceneBlocks("decision"),
  ...sceneBlocks("agent"),
  ...sceneBlocks("remembers"),
  ...sceneBlocks("calls"),
];

const TESTIMONIAL_BLOCKS = [
  `## ${TESTIMONIAL_COPY.label}`,
  `> ${TESTIMONIAL_COPY.lead} ${TESTIMONIAL_COPY.payoff}`,
  TESTIMONIAL_COPY.attribution,
];

const BENTO_BLOCKS = [
  `## ${BENTO_COPY.heading}`,
  ...BENTO_COPY.cards.flatMap((card) => [`### ${card.title}`, segmentMarkdown(card.body)]),
];

const FAQ_BLOCKS = [
  `## ${FAQ_COPY.heading}`,
  ...FAQ_COPY.items.flatMap((item) => [`### ${item.question}`, segmentMarkdown(item.answer)]),
];

export const renderHomepageMarkdown = () =>
  joinBlocks([
    `# ${HOME_PAGE.title}`,
    SITE_META.organizationDescription,
    SITE_META.markdownPreamble,
    ...HERO_BLOCKS,
    ...PILE_BLOCKS,
    ...STORY_BLOCKS,
    ...TESTIMONIAL_BLOCKS,
    ...BENTO_BLOCKS,
    ...FAQ_BLOCKS,
    ...CLOSE_BLOCKS,
    ...FOOTER_BLOCKS,
  ]);
