import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import { ToggleAttrsSchema } from "@reintersect/tiptap/isomorphic/blockUi";
import { decodeAttrs } from "@reintersect/tiptap/isomorphic/blockUiView";
import { Duration, Option, Predicate } from "effect";
import { useEffect, useMemo, useState } from "react";
import { Switch, View } from "react-native";
import { ControlFootnote } from "@/components/blocks/core/feedback";
import { useTheme } from "@/hooks/useTheme";
import { haptics } from "@/lib/haptics";
import { FieldDescription, FieldError, FieldLabel } from "./Field";
import { useScopedInput } from "./useScopedInput";

interface PendingToggle {
  readonly from: boolean;
  readonly next: boolean;
}

const PENDING_TOGGLE_MS = Duration.toMillis(Duration.seconds(8));

export const UiToggle = ({ node }: NodeRendererProps) => {
  const toggle = useMemo(
    () => Option.getOrUndefined(decodeAttrs(ToggleAttrsSchema, node.attrs)),
    [node],
  );
  const { session, store, form, feedback, writable, draft, error, reason, commit } =
    useScopedInput<boolean>(toggle);
  const theme = useTheme();
  const [pending, setPending] = useState<PendingToggle | null>(null);

  useEffect(() => {
    if (pending === null) return undefined;
    const timer = setTimeout(() => setPending(null), PENDING_TOGGLE_MS);

    return () => clearTimeout(timer);
  }, [pending]);

  if (!toggle || session.mode.kind === "static") return null;

  const checkedValue = () => {
    if (form) return store.flag(toggle.input) ?? toggle.value ?? false;
    if (toggle.scope === "viewer") {
      const own = session.viewerValue(toggle.input);

      return Predicate.isBoolean(own) ? own : (toggle.value ?? false);
    }
    return draft ?? toggle.value ?? false;
  };
  const checked = checkedValue();
  const ownValue = toggle.scope === "viewer" && !form;
  const shown = pending !== null && pending.from === checked ? pending.next : checked;

  return (
    <View className="min-w-0">
      <View className="min-w-0 flex-row items-center justify-between gap-3">
        <View className="min-w-0 shrink gap-0.5">
          <FieldLabel label={toggle.label} />
          {toggle.description ? <FieldDescription text={toggle.description} /> : null}
        </View>
        <Switch
          testID={`toggle-${toggle.input}`}
          value={shown}
          disabled={!writable}
          accessibilityLabel={toggle.label}
          accessibilityHint={toggle.description}
          trackColor={{ true: theme.primary }}
          thumbColor={shown ? theme.primaryForeground : undefined}
          style={{ opacity: writable ? 1 : 0.5 }}
          onValueChange={(next) => {
            haptics.select();
            if (ownValue) setPending({ from: checked, next });
            void commit(next);
          }}
        />
      </View>
      <FieldError error={error} className="mt-1.5" />
      <ControlFootnote feedback={feedback} reason={reason} />
    </View>
  );
};
