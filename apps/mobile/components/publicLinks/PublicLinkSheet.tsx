import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { useEffect, useRef } from "react";
import { ScrollView, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { usePublicLink } from "@/hooks/publicLinks/usePublicLink";
import { captureMobileEvent } from "@/lib/analytics";
import {
  AccessRow,
  CreateLinkButton,
  LinkField,
  LinkFooter,
  RepliesRow,
  RetryButton,
  StopSharingButton,
} from "./PublicLinkSheetParts";
import { copyPublicLink, sharePublicLink } from "./publicLinkActions";
import { sheetView } from "./publicLinkSheetView";
import { useRepliesConfirm } from "./useRepliesConfirm";

export interface PublicLinkSheetProps {
  open: boolean;
  source: PublicLinkSource;
  entry: PublicLinkEntry;
  onClose: () => void;
  onDismiss: () => void;
}

export const PublicLinkSheet = ({
  open,
  source,
  entry,
  onClose,
  onDismiss,
}: PublicLinkSheetProps) => {
  const store = usePublicLink(source);
  const view = sheetView({ store, source });
  const replies = useRepliesConfirm({
    shared: view.shared,
    onUpdate: store.update,
    onSetIncludeReplies: store.setIncludeReplies,
  });
  const reported = useRef(false);
  const { share } = view;
  const hasLink = store.link !== undefined;

  useEffect(() => {
    if (!open || view.loading || reported.current) return;

    reported.current = true;
    captureMobileEvent("public_link_dialog_opened", {
      link_kind: source.kind,
      entry,
      has_link: hasLink,
    });
  }, [open, view.loading, source.kind, entry, hasLink]);

  const close = () => {
    replies.cancel();
    onClose();
  };

  const stop = () => {
    replies.cancel();
    store.stop();
  };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onDismiss} testID="publicLinkSheet">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="gap-4 px-4 pb-6">
        <Text
          accessibilityRole="header"
          accessibilityHint={m.public_links_dialog_description()}
          className="font-semibold text-headline"
        >
          {view.title}
        </Text>
        <View className="gap-6">
          <View className="gap-3">
            <AccessRow access={view.access} title={view.accessTitle} hint={view.accessHint} />
            {share === null ? null : (
              <LinkField
                url={share.url}
                pending={store.pending}
                onCopy={() => copyPublicLink(share)}
                onShare={() => void sharePublicLink(share)}
              />
            )}
          </View>
          {view.showReplies ? (
            <RepliesRow
              checked={replies.checked}
              disabled={store.pending !== null}
              onChange={replies.flip}
            />
          ) : null}
          {view.footer === null ? null : (
            <LinkFooter
              line={view.footer}
              confirmMessage={replies.message}
              pending={store.pending}
              onAsk={replies.ask}
              onCancel={replies.cancel}
              onConfirm={replies.confirm}
            />
          )}
          {view.showRetry ? <RetryButton onPress={store.retry} /> : null}
          {view.showStop ? <StopSharingButton onPress={stop} /> : null}
          {view.showCreate ? (
            <CreateLinkButton
              pending={store.pending}
              onPress={() => store.create(source.kind === "post" && replies.draft)}
            />
          ) : null}
        </View>
      </ScrollView>
    </GlassSheet>
  );
};
