import { m } from "@reintersect/copy/messages";
import { String } from "effect";

export const storyDisplayTitle = (title: string) => {
  const trimmed = String.trim(title);

  return String.isNonEmpty(trimmed) ? trimmed : m.stories_untitled();
};
