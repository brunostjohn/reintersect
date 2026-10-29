import type { StoryGateCommand } from "@reintersect/backend/client";
import { m } from "@reintersect/copy/messages";

export const storyGateFailure = ({ _tag }: Pick<StoryGateCommand, "_tag">) =>
  _tag === "widen" ? m.stories_page_gate_widen_failed() : m.stories_page_gate_failed();
