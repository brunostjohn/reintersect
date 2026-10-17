import type { Duration } from "effect";
import type { WhenChoice, WhenPreset } from "./types";
import { m } from "@reintersect/copy/messages";
import { Fragment, useState } from "react";
import { View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { SheetHeader } from "@/components/native/SheetHeader";
import { haptics } from "@/lib/haptics";
import { useWhenField } from "./useWhenField";
import { WhenField } from "./WhenField";
import { WhenRow } from "./WhenRow";
import { formatWhen } from "./whenTime";

interface WhenSheetContent<Key extends string> {
  readonly title: string;
  readonly label: string;
  readonly placeholder: string;
  readonly tooFar: string;
  readonly max: Duration.DurationInput;
  readonly presets: ReadonlyArray<WhenPreset<Key>>;
  readonly onPick: (choice: WhenChoice<Key>) => void;
  readonly now?: () => number;
  readonly initialText?: string;
}

export interface WhenSheetProps<Key extends string> extends WhenSheetContent<Key> {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onDismiss?: () => void;
  readonly testID?: string;
}

interface WhenSheetBodyProps<Key extends string> extends WhenSheetContent<Key> {
  readonly onClose: () => void;
  readonly testID: string;
}

const WhenSheetBody = <Key extends string>({
  title,
  label,
  placeholder,
  tooFar,
  max,
  presets,
  onPick,
  now = Date.now,
  initialText,
  onClose,
  testID,
}: WhenSheetBodyProps<Key>) => {
  const field = useWhenField({ initialText, max, now });
  const { when, nowMs } = field;

  const pick = (choice: WhenChoice<Key>) => {
    haptics.select();
    onPick(choice);
    onClose();
  };

  const pickPreset = (preset: WhenPreset<Key>) =>
    pick({ key: preset.key, source: "preset", untilMs: preset.until?.(now()) ?? null });

  return (
    <View className="pb-4">
      <SheetHeader
        title={title}
        cancel={{
          label: m.common_actions_cancel(),
          onPress: onClose,
          testID: `${testID}Cancel`,
        }}
        confirm={
          when.status === "ready"
            ? {
                label: formatWhen(when.untilMs, nowMs),
                onPress: () => pick({ source: "typed", untilMs: when.untilMs }),
                testID: `${testID}Confirm`,
              }
            : undefined
        }
      />
      <View className="px-4 pt-2">
        <WhenField
          field={field}
          label={label}
          placeholder={placeholder}
          tooFar={tooFar}
          onSubmit={pick}
          testID={`${testID}Field`}
        />
        {presets.map((preset) => (
          <Fragment key={preset.key}>
            {preset.separated ? <View className="mx-1.5 my-1.5 h-px bg-foreground/10" /> : null}
            <WhenRow
              label={preset.label}
              icon={preset.icon}
              checked={preset.checked}
              onPress={() => pickPreset(preset)}
              testID={`${testID}Preset-${preset.key}`}
            />
          </Fragment>
        ))}
      </View>
    </View>
  );
};

export const WhenSheet = <Key extends string>({
  open,
  onClose,
  onDismiss,
  testID = "whenSheet",
  ...content
}: WhenSheetProps<Key>) => {
  const [session, setSession] = useState(0);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setSession(session + 1);
  }

  return (
    <GlassSheet open={open} onClose={onClose} onDismiss={onDismiss} testID={testID}>
      <WhenSheetBody key={session} {...content} onClose={onClose} testID={testID} />
    </GlassSheet>
  );
};
