import type { WhenFieldState, WhenTime, WhenTypedChoice } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { TextField } from "@/components/native/TextField";
import { WhenRow } from "./WhenRow";
import { formatWhen } from "./whenTime";

export interface WhenFieldProps {
  readonly field: WhenFieldState;
  readonly label: string;
  readonly placeholder: string;
  readonly tooFar: string;
  readonly onSubmit: (choice: WhenTypedChoice) => void;
  readonly autoFocus?: boolean;
  readonly testID?: string;
}

interface WhenStatusProps {
  readonly when: Exclude<WhenTime, { readonly status: "empty" }>;
  readonly nowMs: number;
  readonly tooFar: string;
  readonly onPick: () => void;
  readonly testID: string;
}

const WhenStatus = ({ when, nowMs, tooFar, onPick, testID }: WhenStatusProps) => {
  if (when.status === "ready") {
    return (
      <WhenRow
        label={formatWhen(when.untilMs, nowMs)}
        onPress={onPick}
        preview
        testID={`${testID}Preview`}
      />
    );
  }

  const notes = { past: m.common_time_past(), tooFar, unparsed: m.common_time_unparsed() };

  return (
    <View className="min-h-11 justify-center px-3" testID={`${testID}Note`}>
      <Text className="text-[16px] text-muted-foreground leading-5">{notes[when.status]}</Text>
    </View>
  );
};

export const WhenField = ({
  field,
  label,
  placeholder,
  tooFar,
  onSubmit,
  autoFocus = false,
  testID = "whenField",
}: WhenFieldProps) => {
  const { when, nowMs, text, setText } = field;

  const submit = () => {
    if (when.status === "ready") onSubmit({ source: "typed", untilMs: when.untilMs });
  };

  return (
    <View>
      <TextField
        testID={testID}
        value={text}
        onChangeText={setText}
        placeholder={placeholder}
        accessibilityLabel={label}
        autoFocus={autoFocus}
        autoCapitalize="none"
        autoComplete="off"
        autoCorrect={false}
        spellCheck={false}
        returnKeyType="done"
        submitBehavior="submit"
        onSubmitEditing={submit}
        containerClassName="rounded-lg border-foreground/10"
      />
      <View accessibilityLiveRegion="polite" className="mt-1">
        {when.status === "empty" ? null : (
          <WhenStatus when={when} nowMs={nowMs} tooFar={tooFar} onPick={submit} testID={testID} />
        )}
      </View>
    </View>
  );
};
