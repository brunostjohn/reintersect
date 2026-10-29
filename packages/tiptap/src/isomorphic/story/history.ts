import { Extension } from "@tiptap/core";
import {
  STORY_HISTORY_AT_ATTR,
  STORY_HISTORY_DATE_NODE_TYPES,
  STORY_HISTORY_UNTIL_ATTR,
} from "./attrs.ts";
import { storyDataAttribute } from "./html.ts";

export const StoryHistoryDates = Extension.create({
  name: "storyHistoryDates",

  addGlobalAttributes: () => [
    {
      types: [...STORY_HISTORY_DATE_NODE_TYPES],
      attributes: {
        [STORY_HISTORY_AT_ATTR]: {
          ...storyDataAttribute({ key: STORY_HISTORY_AT_ATTR, html: "data-history-at" }),
          keepOnSplit: false,
        },
        [STORY_HISTORY_UNTIL_ATTR]: {
          ...storyDataAttribute({ key: STORY_HISTORY_UNTIL_ATTR, html: "data-history-until" }),
          keepOnSplit: false,
        },
      },
    },
  ],
});
