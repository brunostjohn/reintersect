import type { QueryResultType } from "@reintersect/database/zero";
import type { JSONContent } from "@tiptap/core";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { JsonContentSchema, plainTextFromContent } from "@reintersect/tiptap/isomorphic";
import { mutators, queries } from "@reintersect/zero";
import { Array, Option, Schema } from "effect";
import { Stack, useRouter } from "expo-router";
import { FileText } from "lucide-react-native";
import { useMemo } from "react";
import { View } from "react-native";
import { DraftCard } from "@/components/composer/DraftCard";
import { EmptyState } from "@/components/EmptyState";
import { ListError } from "@/components/ListError";
import { confirmDestructive } from "@/lib/confirm";
import { withListRowKey } from "@/lib/lists/listRowKey";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { showToast } from "@/lib/toast";

const EXCERPT_LIMIT = 400;

const LIST_PADDING = { paddingTop: 16, paddingBottom: 32 };

const DRAFT_GAP = { gap: 16 };

const DRAFT_CARD_ESTIMATE = 227;

type Draft = QueryResultType<typeof queries.postDrafts.mine>[number];

interface DraftCircle {
  readonly emoji: string;
  readonly name: string;
}

const draftText = (value: unknown) =>
  plainTextFromContent(Schema.decodeUnknownSync(JsonContentSchema)(value) as JSONContent)
    .replace(/\s+/g, " ")
    .trim();

const failedResult = () => ({ type: "error" as const });

const draftKey = (draft: Draft) => draft.id;

export default function DraftsScreen() {
  const router = useRouter();
  const z = useZero();
  const [drafts, details] = useQuery(queries.postDrafts.mine());
  const [circles] = useQuery(queries.circles.myCircles());
  const circleById = useMemo(
    () =>
      new Map<string, DraftCircle>(
        Array.filterMap(circles, ({ team }) =>
          Option.map(
            Option.fromNullable(team),
            ({ id, emoji, name }) => [id, { emoji, name }] as const,
          ),
        ),
      ),
    [circles],
  );

  const deleteDraft = async (id: string) => {
    const { client, server } = z.mutate(mutators.postDraft.delete({ id }));
    const serverResult = server.catch(failedResult);
    const clientResult = await client.catch(failedResult);

    if (clientResult.type === "error") {
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.composer_drafts_delete_failed(),
      });
      return;
    }

    if ((await serverResult).type === "error") {
      showToast({
        detail: m.composer_drafts_delete_failed_restored(),
        kind: "error",
        title: m.composer_drafts_delete_failed(),
      });
    }
  };

  const confirmDelete = (id: string, title: string) =>
    confirmDestructive({
      cancelLabel: m.composer_drafts_delete_keep(),
      confirmLabel: m.composer_drafts_delete_draft(),
      message: m.composer_drafts_delete_description({ title }),
      onConfirm: () => void deleteDraft(id),
      title: m.composer_drafts_delete_title(),
    });

  const renderDraft = (draft: Draft) => {
    const title = draftText(draft.title) || m.composer_drafts_untitled();

    return (
      <View className="px-4">
        <DraftCard
          key={draft.id}
          id={draft.id}
          title={title}
          excerpt={draftText(draft.content).slice(0, EXCERPT_LIMIT)}
          circle={draft.teamId == null ? undefined : circleById.get(draft.teamId)}
          updatedAt={draft.updatedAt}
          onOpen={() => router.push(`/composer?draftId=${draft.id}`)}
          onDelete={() => confirmDelete(draft.id, title)}
        />
      </View>
    );
  };

  return (
    <>
      <Stack.Screen options={{ headerLargeTitle: true, title: m.common_labels_drafts() }} />
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS["square-pen"]}
          iconRenderingMode="template"
          accessibilityLabel={m.common_labels_new_conversation()}
          onPress={() => router.push("/composer")}
        />
      </Stack.Toolbar>
      <LegendList
        testID="draftsScreen"
        data={drafts}
        extraData={circleById}
        keyExtractor={draftKey}
        recycleItems
        estimatedItemSize={DRAFT_CARD_ESTIMATE}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={LIST_PADDING}
        columnWrapperStyle={DRAFT_GAP}
        ListHeaderComponent={
          details.type === "error" ? <ListError message={m.composer_drafts_load_failed()} /> : null
        }
        ListEmptyComponent={
          details.type === "complete" ? (
            <EmptyState
              testID="draftsEmptyState"
              icon={FileText}
              message={m.composer_drafts_empty_title()}
              detail={m.composer_drafts_empty_description()}
              action={{
                label: m.composer_drafts_empty_start(),
                onPress: () => router.push("/composer"),
              }}
            />
          ) : null
        }
        renderItem={withListRowKey(draftKey, ({ item }) => renderDraft(item))}
      />
    </>
  );
}
