import type { JSONContent } from "@tiptap/core";
import type { GlassSheetHandle } from "@/components/native/GlassSheet";
import type { TextReactionSourceRow } from "@/components/textReactions/types";
import {
  markTextReactions,
  TiptapContent,
  TiptapContentProvider,
  useTiptapContentOptions,
} from "@reintersect/tiptap/react-native";
import { useEffect, useRef, useState } from "react";
import { renderContentMention } from "@/components/content/ContentMention";
import { renderConversationQuoteSource } from "@/components/content/ConversationQuoteSource";
import { renderReferenceBlock } from "@/components/content/ReferenceBlock";
import { renderReferenceIcon } from "@/components/content/referenceIcon";
import { TextReactionSheet } from "@/components/textReactions/TextReactionSheet";
import { groupTextReactions, markerStack } from "@/components/textReactions/textReactionGroups";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";

export interface TextReactionBodyProps {
  content: JSONContent | null | undefined;
  reactions: readonly TextReactionSourceRow[];
  className?: string;
  textClassName?: string;
}

export const TextReactionBody = ({
  content,
  reactions,
  className,
  textClassName,
}: TextReactionBodyProps) => {
  const myMemberId = useMyMemberId();
  const contentOptions = useTiptapContentOptions();
  const sheetRef = useRef<GlassSheetHandle>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);

  const groups = groupTextReactions({ reactions, myMemberId });
  const openGroup = groups.find((group) => group.key === openKey) ?? null;
  const marked =
    content &&
    markTextReactions({
      content,
      targets: groups.map((group) => ({
        key: group.key,
        anchor: group.anchor,
        marker: markerStack(group.rows),
      })),
    });

  useEffect(() => {
    if (openKey !== null && openGroup === null) sheetRef.current?.dismiss();
  }, [openKey, openGroup]);

  const showReactions = (key: string) => {
    haptics.select();
    setOpenKey(key);
    sheetRef.current?.present();
  };

  return (
    <>
      <TiptapContentProvider
        {...contentOptions}
        renderReferenceIcon={contentOptions.renderReferenceIcon ?? renderReferenceIcon}
        renderMention={contentOptions.renderMention ?? renderContentMention}
        renderConversationQuoteSource={
          contentOptions.renderConversationQuoteSource ?? renderConversationQuoteSource
        }
        renderReferenceBlock={contentOptions.renderReferenceBlock ?? renderReferenceBlock}
        onPressTextReaction={showReactions}
      >
        <TiptapContent content={marked} className={className} textClassName={textClassName} />
      </TiptapContentProvider>
      <TextReactionSheet sheetRef={sheetRef} group={openGroup} onDismiss={() => setOpenKey(null)} />
    </>
  );
};
