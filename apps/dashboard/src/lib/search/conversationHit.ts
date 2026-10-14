import { m } from "@reintersect/copy/messages";
import { conversationTitleText } from "@reintersect/effect/clientUtils";
import { Option } from "effect";

interface ConversationHit {
  readonly titleWithoutMarkdown?: string | null | undefined;
  readonly betterTitle?: string | null | undefined;
}

export const conversationHitTitle = ({ titleWithoutMarkdown, betterTitle }: ConversationHit) =>
  Option.getOrElse(
    conversationTitleText({ written: titleWithoutMarkdown, machine: betterTitle }),
    () => m.common_labels_untitled_post(),
  );
