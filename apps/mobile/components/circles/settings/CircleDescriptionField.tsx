import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, TEAM_DESCRIPTION_MAX_LENGTH } from "@reintersect/zero";
import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { FormField } from "@/components/native/FormField";
import { TextField } from "@/components/native/TextField";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const AUTOSAVE_DELAY_MS = 500;

export interface CircleDescriptionFieldProps {
  circleId: string;
  description: string | null;
  editable: boolean;
}

export const CircleDescriptionField = ({
  circleId,
  description,
  editable,
}: CircleDescriptionFieldProps) => {
  const z = useZero();
  const [draft, setDraft] = useState(description ?? "");
  const saved = useRef(description);

  const persist = useCallback(
    (value: string) => {
      const next = value.trim() || null;
      if (next === saved.current) return;
      saved.current = next;
      const reportFailure = () =>
        showToast({ kind: "error", title: m.settings_circle_description_update_failed() });
      const result = z.mutate(mutators.team.updateDescription({ description: next, id: circleId }));
      runMutation(result, { silent: true });
      void result.server.then((settled) => {
        if (settled.type === "error") reportFailure();
      }, reportFailure);
    },
    [circleId, z],
  );

  useEffect(() => {
    const timer = setTimeout(() => persist(draft), AUTOSAVE_DELAY_MS);
    return () => clearTimeout(timer);
  }, [draft, persist]);

  return (
    <FormField label={m.settings_circle_description_label()} className="mt-8">
      <TextField
        testID="circleSettingsDescriptionInput"
        multiline
        value={draft}
        onChangeText={setDraft}
        onEndEditing={() => persist(draft)}
        placeholder={m.settings_circle_description_placeholder()}
        accessibilityLabel={m.settings_circle_description_label()}
        maxLength={TEAM_DESCRIPTION_MAX_LENGTH}
        editable={editable}
      />
      <View className="mt-2 flex-row items-start gap-4">
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-[18px]">
          {m.settings_circle_description_help()}
        </Text>
        <Text className="text-[13px] text-muted-foreground leading-[18px] tabular-nums">
          {`${draft.length}/${TEAM_DESCRIPTION_MAX_LENGTH}`}
        </Text>
      </View>
    </FormField>
  );
};
