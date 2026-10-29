import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { PUBLIC_STORY_STORY_FIXTURES } from "./publicStoryStoryFixture";
import {
  publicLinkEmbedPeople,
  publicLinkExcerpt,
  publicLinkFacts,
  publicLinkPeople,
  publicLinkTitle,
} from "./summary";

const { story, noStands, untitled } = PUBLIC_STORY_STORY_FIXTURES;

describe("public story summary", () => {
  it("titles a story by its title, or the app's untitled name", () => {
    expect(publicLinkTitle(story)).toBe("Mobile app launch");
    expect(publicLinkTitle(untitled)).toBe(m.stories_untitled());
  });

  it("uses where it stands as the excerpt, never the story's words", () => {
    expect(publicLinkExcerpt(story)).toEqual(Option.some(story.payload.masthead.whereStands));
    expect(publicLinkExcerpt(noStands)).toEqual(Option.none());
  });

  it("labels a story and says where it is in the loop", () => {
    expect(publicLinkFacts(story)).toEqual([
      { text: m.public_links_viewer_og_story(), accent: true },
      { text: m.circle_chat_status_phase({ phase: "doing" }), accent: false },
    ]);
  });

  it("shows the story's people, or who shared it when there are none", () => {
    expect(Array.map(publicLinkPeople(story), ({ name }) => name)).toEqual(
      Array.map(story.payload.masthead.people, ({ name }) => name),
    );
    expect(publicLinkEmbedPeople(story)).toHaveLength(3);
    expect(publicLinkPeople(untitled)).toEqual([untitled.sharer]);
  });
});
