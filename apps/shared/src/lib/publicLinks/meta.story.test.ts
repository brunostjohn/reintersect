import { m } from "@reintersect/copy/messages";
import { describe, expect, it } from "vitest";
import { publicLinkMetaTags } from "./meta";
import { PUBLIC_STORY_STORY_FIXTURES } from "./publicStoryStoryFixture";

const { story, noStands, untitled } = PUBLIC_STORY_STORY_FIXTURES;

const SHARE_ORIGIN = "https://shared.reintersect.test/";

const TOKEN = "Ev7uQf3cWzq2LpN5sXk8Yb1TmR9aHd4GjC6oVe0iUyA";

const PAGE_URL = `https://shared.reintersect.test/story/${TOKEN}`;

const PAGE = {
  shareOrigin: SHARE_ORIGIN,
  pagePath: `/story/${TOKEN}`,
  embedPath: `/embed/story/${TOKEN}`,
  oembedUrl: `https://shared.reintersect.test/oembed?url=${encodeURIComponent(PAGE_URL)}&format=json`,
};

describe("publicLinkMetaTags for a story", () => {
  it("titles the page with the story and describes it with where it stands", () => {
    const meta = publicLinkMetaTags({ link: story, ...PAGE });

    expect(meta).toMatchObject({
      title: "Mobile app launch | Reintersect",
      canonical: PAGE_URL,
      description: story.payload.masthead.whereStands,
      openGraph: {
        type: "article",
        title: "Mobile app launch",
        images: [
          {
            url: `${PAGE_URL}/og.png`,
            alt: "Mobile app launch, shared from Acme on Reintersect",
          },
        ],
      },
      twitter: { player: `https://shared.reintersect.test/embed/story/${TOKEN}` },
    });
  });

  it("falls back to the workspace when nothing says where the story stands", () => {
    expect(publicLinkMetaTags({ link: noStands, ...PAGE }).description).toBe(
      m.public_links_viewer_description_story({ workspace: "Acme" }),
    );
  });

  it("names an untitled story the way the app does", () => {
    const meta = publicLinkMetaTags({ link: untitled, ...PAGE });

    expect(meta.title).toBe(`${m.stories_untitled()} | Reintersect`);
    expect(meta.additionalLinkTags).toMatchObject([{ title: m.stories_untitled() }]);
  });
});
