import type { DecisionSheetMode } from "@/components/posts/decisionState";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ScrollView } from "react-native";
import { FormField } from "@/components/native/FormField";
import { NativeSheet } from "@/components/native/NativeSheet";
import { TextField } from "@/components/native/TextField";

interface SheetCopy {
  title: () => string;
  description: () => string;
  hint: () => string;
  placeholder: () => string;
  confirm: () => string;
}

const SHEET_COPY: Record<DecisionSheetMode, SheetCopy> = {
  resolve: {
    title: m.circles_resolve_title,
    description: m.circles_resolve_description,
    hint: m.circles_resolve_note_hint,
    placeholder: m.circles_resolve_note_placeholder,
    confirm: m.circles_resolve_action,
  },
  update: {
    title: m.circles_update_decision_title,
    description: m.circles_update_decision_description,
    hint: m.circles_update_decision_note_hint,
    placeholder: m.circles_update_decision_note_placeholder,
    confirm: m.circles_post_actions_update_decision,
  },
  retry: {
    title: m.circles_update_decision_retry_title,
    description: m.circles_update_decision_retry_description,
    hint: m.circles_update_decision_note_hint,
    placeholder: m.circles_update_decision_note_placeholder,
    confirm: m.common_actions_start_again,
  },
};

export interface DecisionResolveSheetProps {
  open: boolean;
  mode: DecisionSheetMode;
  note: string;
  onChangeNote: (note: string) => void;
  onClose: () => void;
  onConfirm: () => void;
}

export const DecisionResolveSheet = ({
  open,
  mode,
  note,
  onChangeNote,
  onClose,
  onConfirm,
}: DecisionResolveSheetProps) => {
  const copy = SHEET_COPY[mode];

  return (
    <NativeSheet
      visible={open}
      title={copy.title()}
      onClose={onClose}
      cancel={{ label: m.common_actions_cancel(), onPress: onClose }}
      confirm={{
        label: copy.confirm(),
        onPress: onConfirm,
        testID: "decisionConfirmButton",
      }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        automaticallyAdjustKeyboardInsets
        contentContainerClassName="pb-10"
      >
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-[21px]">
          {copy.description()}
        </Text>
        <FormField helper={copy.hint()} className="mt-5">
          <TextField
            testID="decisionNoteInput"
            multiline
            value={note}
            onChangeText={onChangeNote}
            placeholder={copy.placeholder()}
            accessibilityLabel={m.circles_action_instructions_label()}
          />
        </FormField>
      </ScrollView>
    </NativeSheet>
  );
};
