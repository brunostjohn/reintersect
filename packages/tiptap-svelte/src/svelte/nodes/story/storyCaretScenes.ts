// i18n-ignore-file: Storybook scenes for the caret harness
import type { Editor, JSONContent } from "@tiptap/core";
import type { LocalStoryRoom } from "./localStoryRoomFixtures.ts";
import { STORY_NODE } from "@reintersect/tiptap/isomorphic/story/attrs";
import { Match } from "effect";
import { cursorFor, isBound, STORY_FIXTURE_AVATAR_URL } from "./localStoryRoomFixtures.ts";

export type StoryCaretScene =
  | "agentWriting"
  | "memberAvatar"
  | "memberFallback"
  | "memberSelection";

interface PlaceCaretSceneOptions {
  readonly editor: Editor;
  readonly room: LocalStoryRoom;
  readonly scene: StoryCaretScene;
}

interface SceneOffsets {
  readonly first: (offset: number) => number;
  readonly second: (offset: number) => number;
}

const FIRST_PARAGRAPH =
  "The beta opens to the first hundred teams on Friday, with support watching the feedback channel.";

const SECOND_PARAGRAPH = "Pricing stays as it is until the launch review settles the annual plan.";

const BROKEN_AVATAR_URL = "https://images.invalid/katherine.png";

const SCENE_POLL_MS = 50;

const KATHERINE = { kind: "member", memberId: "member-katherine", name: "Katherine Johnson" };

const HEDY = { kind: "member", memberId: "member-hedy", name: "Hedy Lamarr" };

export const STORY_CARET_SCENE_CONTENT: JSONContent = {
  type: "doc",
  content: [
    {
      type: STORY_NODE.title,
      attrs: { emoji: "🚀" },
      content: [{ type: "text", text: "Mobile launch" }],
    },
    { type: "paragraph", content: [{ type: "text", text: FIRST_PARAGRAPH }] },
    { type: "paragraph", content: [{ type: "text", text: SECOND_PARAGRAPH }] },
  ],
};

const sceneOffsets = (editor: Editor): SceneOffsets => {
  const { doc } = editor.state;
  const firstStart = (doc.firstChild?.nodeSize ?? 0) + 1;
  const secondStart = firstStart + (doc.maybeChild(1)?.nodeSize ?? 0);

  return {
    first: (offset) => firstStart + offset,
    second: (offset) => secondStart + offset,
  };
};

const placeScene = ({ editor, room, scene }: PlaceCaretSceneOptions) => {
  const cursor = cursorFor(editor);
  const { first, second } = sceneOffsets(editor);
  const { katherine, hedy, agent } = room.scripted;

  Match.value(scene).pipe(
    Match.when("agentWriting", () =>
      agent.setLocalState({
        user: { kind: "agent", writing: true },
        cursor: cursor(second(SECOND_PARAGRAPH.length)),
      }),
    ),
    Match.when("memberAvatar", () =>
      katherine.setLocalState({
        user: { ...KATHERINE, avatarUrl: STORY_FIXTURE_AVATAR_URL },
        cursor: cursor(first(35)),
      }),
    ),
    Match.when("memberFallback", () => {
      katherine.setLocalState({
        user: { ...KATHERINE, avatarUrl: BROKEN_AVATAR_URL },
        cursor: cursor(first(35)),
      });
      hedy.setLocalState({ user: { ...HEDY, avatarUrl: null }, cursor: cursor(second(28)) });
    }),
    Match.when("memberSelection", () => {
      katherine.setLocalState({
        user: { ...KATHERINE, avatarUrl: STORY_FIXTURE_AVATAR_URL },
        cursor: cursor(first(9), first(41)),
      });
      hedy.setLocalState({
        user: { ...HEDY, avatarUrl: null },
        cursor: cursor(second(70), second(33)),
      });
    }),
    Match.exhaustive,
  );
};

export const placeStoryCaretScene = (options: PlaceCaretSceneOptions) => {
  const timer = setInterval(() => {
    if (!isBound(options.editor)) return;

    clearInterval(timer);
    placeScene(options);
  }, SCENE_POLL_MS);

  return () => {
    clearInterval(timer);
    for (const awareness of Object.values(options.room.scripted)) awareness.setLocalState(null);
  };
};
