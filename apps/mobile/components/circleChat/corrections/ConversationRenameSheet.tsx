import { m } from "@reintersect/copy/messages";
import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { String } from "effect";
import { useState } from "react";
import { View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetHeader } from "@/components/native/SheetHeader";
import { TextField } from "@/components/native/TextField";

const GLASS_FIELD = "border-foreground/10 bg-foreground/5";

export interface ConversationRenameRequest {
  readonly key: number;
  readonly title: string;
  readonly onRename: (title: string) => void;
}

interface RenameBodyProps {
  readonly request: ConversationRenameRequest;
  readonly onDismiss: () => void;
}

const RenameBody = ({ request, onDismiss }: RenameBodyProps) => {
  const [open, setOpen] = useState(true);
  const [value, setValue] = useState(request.title);
  const next = String.trim(value);
  const changed = String.isNonEmpty(next) && next !== String.trim(request.title);
  const close = () => setOpen(false);

  const save = () => {
    if (changed) request.onRename(next);
    close();
  };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onDismiss} testID="conversationRename">
      <View className="pb-4">
        <SheetHeader
          title={m.common_actions_rename()}
          cancel={{
            label: m.common_actions_cancel(),
            onPress: close,
            testID: "conversationRenameCancel",
          }}
          confirm={{
            label: m.common_actions_save(),
            onPress: save,
            disabled: !changed,
            testID: "conversationRenameSave",
          }}
        />
        <View className="px-4 pt-2">
          <TextField
            testID="conversationRenameField"
            containerClassName={GLASS_FIELD}
            value={value}
            onChangeText={setValue}
            accessibilityLabel={m.circle_chat_machine_title_label()}
            placeholder={m.circle_chat_machine_title_label()}
            maxLength={CONVERSATION_TITLE_MAX_LENGTH}
            autoFocus
            selectTextOnFocus
            returnKeyType="done"
            enterKeyHint="done"
            onSubmitEditing={save}
          />
        </View>
      </View>
    </GlassSheet>
  );
};

export interface ConversationRenameSheetProps {
  readonly request: ConversationRenameRequest | null;
  readonly onDismiss: () => void;
}

export const ConversationRenameSheet = ({ request, onDismiss }: ConversationRenameSheetProps) =>
  request === null ? null : (
    <RenameBody key={request.key} request={request} onDismiss={onDismiss} />
  );
