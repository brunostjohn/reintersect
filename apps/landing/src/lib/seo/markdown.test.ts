import type { CopyText } from "$lib/copy/types";
import { describe, expect, it } from "vitest";
import { ABOUT_COPY } from "$lib/copy/about";
import {
  COMPARE_ADDONS,
  COMPARE_CONTRAST,
  COMPARE_COPY,
  COMPARE_FACTS,
  COMPARE_ROWS,
  COMPARE_SOURCES,
  COMPARE_SWITCH,
  COMPARE_THREAD,
} from "$lib/copy/compare";
import { DESKTOP_COPY, DESKTOP_DOWNLOAD_HREF } from "$lib/copy/desktop";
import {
  BENTO_CONNECT_CARD,
  BENTO_COPY,
  BENTO_SLACK_CARD,
  CLOSE_COPY,
  FAQ_COPY,
  HERO_COPY,
  PILE_COPY,
  SCENE_COPY,
  SCENE_LABELS,
  TESTIMONIAL_COPY,
} from "$lib/copy/home";
import { INTEGRATIONS_COPY } from "$lib/copy/integrations";
import { CTA_COPY, SITE_META } from "$lib/copy/site";
import { integrationsCatalog } from "$lib/server/integrations/toolkits";
import {
  ABOUT_PAGE,
  COMPARE_SLACK_PAGE,
  DESKTOP_PAGE,
  HOME_PAGE,
  INTEGRATIONS_PAGE,
  SEO_PAGES,
  segmentMarkdown,
} from "./index";
import {
  renderAboutMarkdown,
  renderCompareSlackMarkdown,
  renderDesktopMarkdown,
  renderHomepageMarkdown,
  renderIntegrationsMarkdown,
  renderLlmsTxt,
} from "./markdown";
import { copySegments, segmentText } from "./segments";

const TESTIMONIAL_QUOTE =
  "No one on our team has time to track all our iterations and micro decisions. Since moving to Reintersect, we noticed our conversations shifted from quick questions and repeating stuff to discussing bigger things because everyone (even Claude/Codex) was already on the same page.";

const castCopy = ["Sam Rivera", "Leo Park"];

const fixtureCopy = ["Fathom", ...castCopy];

const INTEGRATIONS_FIXTURE = integrationsCatalog([
  {
    slug: "gmail",
    name: "Gmail",
    meta: { description: "Email from Google.", categories: [{ id: "email", name: "Email" }] },
  },
  {
    slug: "github",
    name: "GitHub",
    meta: {
      description: "Code hosting and pull requests.",
      categories: [{ id: "developer-tools", name: "Developer Tools" }],
    },
  },
  {
    slug: "fathom",
    name: "Fathom",
    meta: {
      description: "Records, transcribes and summarizes calls.",
      categories: [{ id: "transcription", name: "Transcription" }],
    },
  },
  { slug: "spotify", name: "Spotify", meta: { description: "Music streaming.", categories: [] } },
]);

const storyDocuments = {
  "homepage markdown": renderHomepageMarkdown(),
  "about markdown": renderAboutMarkdown(),
  "compare markdown": renderCompareSlackMarkdown(),
  "desktop markdown": renderDesktopMarkdown(),
  "llms.txt": renderLlmsTxt(),
};

const renderedDocuments = {
  ...storyDocuments,
  "integrations markdown": renderIntegrationsMarkdown(INTEGRATIONS_FIXTURE),
};

const segmentStrings = (text: CopyText) =>
  copySegments(text).map((segment) => (typeof segment === "string" ? segment : segment.text));

describe.each(Object.entries(storyDocuments))("%s", (_label, body) => {
  it.each(fixtureCopy)("keeps the demo workspace and its full names out: %s", (phrase) => {
    expect(body.toLowerCase()).not.toContain(phrase.toLowerCase());
  });
});

describe.each(Object.entries(renderedDocuments))("%s", (_label, body) => {
  it("uses no en or em dash", () => {
    expect(body).not.toMatch(/[\u2013\u2014]/);
  });

  it("ends with a single trailing newline", () => {
    expect(body.endsWith("\n")).toBe(true);
    expect(body.endsWith("\n\n")).toBe(false);
  });
});

describe("homepage markdown", () => {
  const body = renderHomepageMarkdown();

  const pageStrings = [
    HERO_COPY.headline,
    HERO_COPY.subtitle,
    HERO_COPY.narration,
    CTA_COPY.primary,
    CTA_COPY.talk,
    CTA_COPY.backers,
    PILE_COPY.heading,
    ...segmentStrings(PILE_COPY.line),
    PILE_COPY.narration,
    ...Object.values(SCENE_COPY).flatMap((scene) => [scene.heading, scene.line, scene.narration]),
    SCENE_COPY.knows.slackLine,
    SCENE_COPY.knows.slackFootnote,
    TESTIMONIAL_QUOTE,
    "Konstantin Wohlwend, Founder & CEO, Hexclave (YC S24)",
    BENTO_COPY.heading,
    ...BENTO_COPY.cards.flatMap((card) => [card.title, ...segmentStrings(card.body)]),
    FAQ_COPY.heading,
    ...FAQ_COPY.items.flatMap((item) => [item.question, ...segmentStrings(item.answer)]),
    CLOSE_COPY.heading,
    CLOSE_COPY.line,
  ];

  const sectionHeadings = [
    HERO_COPY.headline,
    PILE_COPY.heading,
    SCENE_COPY.knows.heading,
    SCENE_COPY.waiting.heading,
    SCENE_COPY.decision.heading,
    SCENE_COPY.agent.heading,
    SCENE_COPY.remembers.heading,
    SCENE_COPY.calls.heading,
    "Konstantin Wohlwend’s experience with Reintersect",
    BENTO_COPY.heading,
    FAQ_COPY.heading,
    CLOSE_COPY.heading,
  ];

  it("opens with the title, the definition and the preamble", () => {
    expect(
      body.startsWith(
        `# ${HOME_PAGE.title}\n\n${SITE_META.organizationDescription}\n\n${SITE_META.markdownPreamble}\n\n`,
      ),
    ).toBe(true);
  });

  it("sends the reader to the page for the demos", () => {
    expect(body).toContain(`open <${HOME_PAGE.url}> to watch them`);
  });

  it.each(pageStrings)("carries the page string: %s", (copy) => {
    expect(body).toContain(copy);
  });

  it("keeps the sections in page order", () => {
    const positions = sectionHeadings.map((heading) => body.indexOf(`## ${heading}\n`));

    expect(positions).not.toContain(-1);
    expect(positions).toEqual(positions.toSorted((left, right) => left - right));
  });

  it("labels the hero narration", () => {
    expect(body).toContain(`Screen reader narration of the sorting demo: ${HERO_COPY.narration}`);
  });

  it.each(Object.entries(SCENE_COPY))("labels the %s narration", (id, scene) => {
    const label = SCENE_LABELS[id as keyof typeof SCENE_COPY];

    expect(body).toContain(`Screen reader narration of the ${label} demo: ${scene.narration}`);
  });

  it("links the FAQ answer to the talk link", () => {
    expect(body).toContain("You can also [talk to us](https://cal.com/fabia-reintersect/30min).");
  });

  it("links the Slack footnote to its source", () => {
    expect(body).toContain(`<${SCENE_COPY.knows.slackSourceHref}>`);
  });

  it("links the backers to the About page's backers", () => {
    expect(body).toContain(`[${CTA_COPY.backers}](${ABOUT_PAGE.url}#backers)`);
  });

  it.each([
    ["See the same chat in Slack and Reintersect", `${COMPARE_SLACK_PAGE.url}#side-by-side`],
    ["import from Slack", COMPARE_SLACK_PAGE.url],
    ["bring your Slack history with you", `${COMPARE_SLACK_PAGE.url}#moving-over`],
    ["sync Linear, GitHub, and Granola", `${INTEGRATIONS_PAGE.url}#built-in`],
    ["Claude Code, Codex, Cursor, and OpenCode", `${INTEGRATIONS_PAGE.url}#built-in`],
  ])("links %s to %s", (text, href) => {
    expect(body).toContain(`[${text}](${href})`);
  });

  it("closes on the footer", () => {
    expect(body).toContain("Designed and engineered by Reintersect in San Francisco, California.");
    expect(body).toContain(`- [About](${ABOUT_PAGE.url})`);
    expect(body).toContain(`- [Integrations](${INTEGRATIONS_PAGE.url})`);
    expect(body).toContain(`- [Reintersect vs Slack](${COMPARE_SLACK_PAGE.url})`);
    expect(body).toContain("- [hello@reintersect.com](mailto:hello@reintersect.com)");
  });
});

describe("about markdown", () => {
  const body = renderAboutMarkdown();

  it("opens with the page heading", () => {
    expect(body.startsWith(`# ${ABOUT_COPY.heading}\n\n${ABOUT_COPY.mission[0]}\n\n`)).toBe(true);
  });

  it.each([
    ...ABOUT_COPY.mission,
    `## ${ABOUT_COPY.teamHeading}`,
    ...ABOUT_COPY.people.flatMap((person) => [person.name, person.role, person.line]),
    `## ${ABOUT_COPY.backersHeading}`,
    ...ABOUT_COPY.backerPeople.flatMap((backer) => [backer.name, backer.line]),
    ABOUT_COPY.place,
    ...segmentStrings(ABOUT_COPY.contact),
    CLOSE_COPY.heading,
    CLOSE_COPY.line,
  ])("carries the page string: %s", (copy) => {
    expect(body).toContain(copy);
  });

  it("links the contact line", () => {
    expect(body).toContain("[hello@reintersect.com](mailto:hello@reintersect.com)");
  });
});

describe("compare markdown", () => {
  const body = renderCompareSlackMarkdown();

  it("opens with the heading and the intro", () => {
    expect(body.startsWith(`# ${COMPARE_COPY.heading}\n\n${COMPARE_COPY.intro}\n\n`)).toBe(true);
  });

  it("links the backers to the About page's backers", () => {
    expect(body).toContain(`[${CTA_COPY.backers}](${ABOUT_PAGE.url}#backers)`);
  });

  it("links Claude Code and Codex to the integrations page's Built in", () => {
    expect(body).toContain(`[Claude Code and Codex](${INTEGRATIONS_PAGE.url}#built-in)`);
  });

  it("leaves the Slack import unlinked on its own page", () => {
    expect(body).toContain(segmentText(BENTO_SLACK_CARD.body));
    expect(body).not.toContain(`](${COMPARE_SLACK_PAGE.url}#`);
  });

  it("carries both sides of the contrast", () => {
    const { slack, reintersect } = COMPARE_CONTRAST;
    expect(body).toContain(`### ${slack.title}`);
    COMPARE_THREAD.forEach((message) => {
      expect(body).toContain(`**${message.name}**: ${message.text}`);
    });
    expect(body).toContain(slack.narration);
    expect(body).toContain(slack.note);
    expect(body).toContain(`### ${reintersect.title}`);
    expect(body).toContain(reintersect.narration);
    [
      reintersect.agreed.note,
      reintersect.decision.note,
      reintersect.request.note,
      reintersect.work.note,
      reintersect.answer.note,
    ].forEach((note) => {
      expect(body).toContain(`- ${note}`);
    });
    expect(body).toContain(reintersect.note);
  });

  it.each([...COMPARE_FACTS])("carries the fact $id with its sources", (fact) => {
    expect(body).toContain(`### ${fact.title}`);
    expect(body).toContain(fact.body);
  });

  it("quotes Konstantin before Should you switch", () => {
    const quote = body.indexOf(`> ${TESTIMONIAL_COPY.lead} ${TESTIMONIAL_COPY.payoff}`);
    expect(quote).toBeGreaterThan(-1);
    expect(quote).toBeLessThan(body.indexOf(`## ${COMPARE_COPY.switchHeading}`));
  });

  it.each([...COMPARE_SWITCH.switchIf, ...COMPARE_SWITCH.stayIf])(
    "carries the switch line: %s",
    (line) => {
      expect(body).toContain(`- ${segmentMarkdown(line, COMPARE_SLACK_PAGE.path)}`);
    },
  );

  it("renders the side-by-side comparison as a table", () => {
    expect(body).toContain(`|  | ${COMPARE_COPY.tableColumns.join(" | ")} |\n| --- | --- | --- |`);
  });

  it("renders the add-ons as a table", () => {
    expect(body).toContain(
      `|  | ${COMPARE_COPY.addonsColumns.join(" | ")} |\n| --- | --- | --- | --- |`,
    );
  });

  it.each([...COMPARE_ROWS, ...COMPARE_ADDONS])("carries row $id", (row) => {
    expect(body).toContain(`| ${row.label} |`);
    row.cells.forEach((cell) => {
      expect(body).toContain(segmentMarkdown(cell.text, COMPARE_SLACK_PAGE.path));
    });
  });

  it.each([...COMPARE_SOURCES])("lists the source $id", (source) => {
    expect(body).toContain(`[${source.label}](${source.href})`);
    if (source.quote) expect(body).toContain(`> ${source.quote}`);
  });

  it.each([
    COMPARE_COPY.contrastHeading,
    COMPARE_COPY.factsHeading,
    COMPARE_COPY.tableHeading,
    COMPARE_COPY.addonsHeading,
    COMPARE_COPY.addonsLine,
    COMPARE_COPY.switchHeading,
    COMPARE_COPY.switchIfHeading,
    COMPARE_COPY.stayIfHeading,
    COMPARE_COPY.movingHeading,
    segmentText(BENTO_SLACK_CARD.body),
    segmentText(BENTO_CONNECT_CARD.body),
    COMPARE_COPY.primaryCta,
    COMPARE_COPY.secondaryCta,
    COMPARE_COPY.sourcesHeading,
  ])("carries the page string: %s", (copy) => {
    expect(body).toContain(copy);
  });
});

describe("llms.txt", () => {
  const body = renderLlmsTxt();

  it("opens with the llmstxt.org shape", () => {
    expect(
      body.startsWith(
        `# Reintersect\n\n> ${SITE_META.organizationDescription}\n\n${SITE_META.llmsSummary}\n`,
      ),
    ).toBe(true);
  });

  it.each([...SEO_PAGES])("lists $path and its markdown alternate", (page) => {
    expect(body).toContain(`- [${page.title}](${page.url}): ${page.description}`);
    expect(body).toContain(`- [${page.title}](${page.markdownUrl})`);
  });

  it("never links an index.md", () => {
    expect(body).not.toContain("index.md");
  });
});

describe("integrations markdown", () => {
  const body = renderIntegrationsMarkdown(INTEGRATIONS_FIXTURE);

  it("opens with the title and the page line", () => {
    expect(
      body.startsWith(
        `# ${INTEGRATIONS_PAGE.title}\n\n${INTEGRATIONS_COPY.line(INTEGRATIONS_FIXTURE.countLabel)}\n\n`,
      ),
    ).toBe(true);
  });

  it.each([
    INTEGRATIONS_COPY.historyHeading,
    INTEGRATIONS_COPY.historyLine,
    ...INTEGRATIONS_COPY.history.flatMap((item) => [item.name, ...segmentStrings(item.body)]),
    INTEGRATIONS_COPY.builtInHeading,
    INTEGRATIONS_COPY.builtInLine,
    ...INTEGRATIONS_COPY.builtIn.flatMap((item) => [item.name, item.body]),
    INTEGRATIONS_COPY.catalogHeading(INTEGRATIONS_FIXTURE.countLabel),
    INTEGRATIONS_COPY.catalogLine,
    INTEGRATIONS_COPY.buildHeading,
    INTEGRATIONS_COPY.build,
    INTEGRATIONS_COPY.buildCommand,
    CLOSE_COPY.heading,
    CLOSE_COPY.line,
    CTA_COPY.primary,
    CTA_COPY.talk,
  ])("carries the page string: %s", (copy) => {
    expect(body).toContain(copy);
  });

  it("links the developer docs", () => {
    expect(body).toContain(`- [${INTEGRATIONS_COPY.docsLink}](https://developers.reintersect.com)`);
  });

  it("links the Slack import to the Slack comparison", () => {
    expect(body).toContain(`[import from Slack](${COMPARE_SLACK_PAGE.url})`);
  });

  it("lists every toolkit name under its first group, in the page's group order", () => {
    const lists = [
      `### ${INTEGRATIONS_COPY.groups.communication}\n\n- Gmail`,
      `### ${INTEGRATIONS_COPY.groups.developer}\n\n- GitHub`,
      `### ${INTEGRATIONS_COPY.groups.ai}\n\n- Fathom`,
      `### ${INTEGRATIONS_COPY.groups.other}\n\n- Spotify`,
    ];
    const positions = lists.map((list) => body.indexOf(list));

    expect(positions).not.toContain(-1);
    expect(positions).toEqual(positions.toSorted((left, right) => left - right));
  });

  it("names toolkits without their descriptions", () => {
    expect(body).not.toContain("Code hosting and pull requests.");
  });

  it.each(castCopy)("keeps the demo cast out: %s", (phrase) => {
    expect(body.toLowerCase()).not.toContain(phrase.toLowerCase());
  });

  it("names Fathom only as the real tool in the catalogue", () => {
    const mentions = body.split("\n").filter((line) => line.toLowerCase().includes("fathom"));

    expect(mentions).toEqual(["- Fathom"]);
  });

  it("never names the catalogue's vendor", () => {
    expect(body.toLowerCase()).not.toContain("composio");
  });
});

describe("desktop markdown", () => {
  const body = renderDesktopMarkdown();

  it("opens with the heading and says the app is for macOS", () => {
    expect(body.startsWith(`# ${DESKTOP_COPY.heading}\n\n${DESKTOP_COPY.lead}\n\n`)).toBe(true);
    expect(body).toContain(DESKTOP_COPY.markdownPlatform);
  });

  it("links the Mac download and the browser", () => {
    expect(body).toContain(`- [${DESKTOP_COPY.download}](${DESKTOP_DOWNLOAD_HREF})`);
    expect(body).toContain(`- [${DESKTOP_COPY.otherLink}](https://app.reintersect.com/auth)`);
  });

  it.each(DESKTOP_COPY.facts.map((fact) => [fact.title, fact.body]))("keeps %s", (title, text) => {
    expect(body).toContain(`## ${title}\n\n${text}`);
  });

  it("is listed in llms.txt", () => {
    expect(renderLlmsTxt()).toContain(`- [${DESKTOP_PAGE.title}](${DESKTOP_PAGE.markdownUrl})`);
  });
});
