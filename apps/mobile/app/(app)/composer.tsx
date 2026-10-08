import type { JSONContent } from "@tiptap/core";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { analyzeMobileEditability } from "@reintersect/tiptap/enriched";
import { JsonContentSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Schema } from "effect";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { ComposerForm } from "@/components/composer/ComposerForm";
import { ComposerHeader } from "@/components/composer/ComposerHeader";
import { BlockedEditSheet } from "@/components/editor/BlockedEditSheet";
import { ListError } from "@/components/ListError";
import { useEnrichedDraft } from "@/hooks/editor/useEnrichedDraft";
import { useActiveMemberIds } from "@/lib/member";

const isPlainTitle = (title: JSONContent) =>
  title.content?.every(
    (block) =>
      block.type === "paragraph" &&
      block.content?.every((child) => child.type === "text" && !child.marks?.length),
  ) ?? false;

const decodeContent = (value: unknown) =>
  Schema.decodeUnknownSync(JsonContentSchema)(value) as JSONContent;

interface StoredDraft {
  readonly title: unknown;
  readonly content: unknown;
}

const readStoredDraft = (draft: StoredDraft) => {
  const title = decodeContent(draft.title);
  const body = decodeContent(draft.content);
  const editability = analyzeMobileEditability(body);
  return {
    body,
    editability,
    editable: isPlainTitle(title) && editability.editable,
    title,
    titleText: plainTextFromContent(title),
  };
};

type ParsedDraft = ReturnType<typeof readStoredDraft>;

interface StatusProps {
  readonly onCancel: () => void;
}

const ComposerLoading = ({ onCancel }: StatusProps) => (
  <View className="flex-1 items-center justify-center gap-3 bg-elevated">
    <ComposerHeader onCancel={onCancel} />
    <ActivityIndicator />
    <Text className="text-muted-foreground text-subhead">{m.common_status_loading()}</Text>
  </View>
);

const ComposerLoadError = ({
  onCancel,
  onRetry,
}: StatusProps & { readonly onRetry: () => void }) => (
  <View className="flex-1 bg-elevated">
    <ComposerHeader onCancel={onCancel} />
    <ListError
      message={m.composer_drafts_load_failed()}
      action={{ label: m.common_actions_retry(), onPress: onRetry }}
    />
  </View>
);

const ComposerMissingDraft = ({ onCancel }: StatusProps) => (
  <View className="flex-1 items-center justify-center bg-elevated px-8">
    <ComposerHeader onCancel={onCancel} />
    <Text className="text-center text-body text-muted-foreground">
      {m.composer_draft_missing()}
    </Text>
  </View>
);

const ComposerBlockedDraft = ({
  draft,
  onCancel,
}: StatusProps & { readonly draft: ParsedDraft }) => (
  <View className="flex-1 gap-3 bg-elevated px-4 pt-4">
    <ComposerHeader onCancel={onCancel} />
    <TiptapContent content={draft.title} textClassName="font-semibold text-title3" />
    <TiptapContent content={draft.body} textClassName="text-body" />
    <BlockedEditSheet
      reasons={draft.editability.editable ? [] : draft.editability.reasons}
      webPath="/drafts"
      onDismiss={onCancel}
    />
  </View>
);

export default function ComposerScreen() {
  const [retry, setRetry] = useState(0);
  return <ComposerBody key={retry} onRetry={() => setRetry((attempt) => attempt + 1)} />;
}

const ComposerBody = ({ onRetry }: { onRetry: () => void }) => {
  const router = useRouter();
  const { draftId } = useLocalSearchParams<{ draftId?: string }>();
  const { memberId, orgId } = useActiveMemberIds();
  const memberKey = `${orgId}::${memberId}::composer${draftId ? `::${draftId}` : ""}`;
  const [draft, draftDetails] = useQuery(
    draftId ? queries.postDrafts.byId({ id: draftId }) : undefined,
  );

  const titleDraft = useEnrichedDraft({ draftKey: `${memberKey}::title` });
  const bodyDraft = useEnrichedDraft({ draftKey: `${memberKey}::bodyHtml` });
  const close = () => router.back();
  const draftState = draftId ? draftDetails.type : "complete";

  if (!(titleDraft.hydrated && bodyDraft.hydrated) || draftState === "unknown") {
    return <ComposerLoading onCancel={close} />;
  }
  if (draftState === "error") return <ComposerLoadError onCancel={close} onRetry={onRetry} />;
  if (draftId && !draft) return <ComposerMissingDraft onCancel={close} />;

  const stored = draft ? readStoredDraft(draft) : null;
  if (stored && !stored.editable) {
    return <ComposerBlockedDraft draft={stored} onCancel={close} />;
  }
  const editable = stored?.editability.editable ? stored.editability : null;

  return (
    <ComposerForm
      initialTitle={titleDraft.restoredHtml ?? stored?.titleText ?? ""}
      onTitleChange={titleDraft.reportHtml}
      initialBodyHtml={bodyDraft.restoredHtml}
      initialBodyContent={editable?.body}
      initialTrailingAttachments={editable?.trailingAttachments ?? []}
      onBodyHtmlChange={bodyDraft.reportHtml}
      attachmentDraftKey={`${memberKey}::attachments`}
      initialTeamId={draft?.teamId}
      draftId={draftId}
      onClearDrafts={({ bodyHtml, title }) => {
        titleDraft.clearIfUnchanged(title);
        bodyDraft.clearIfUnchanged(bodyHtml);
      }}
      onDiscardDrafts={() => {
        titleDraft.clear();
        bodyDraft.clear();
      }}
    />
  );
};
