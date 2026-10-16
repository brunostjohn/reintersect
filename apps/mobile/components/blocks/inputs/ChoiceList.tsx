import type { ChoiceOptionView, ChoiceResult } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ChoiceAppearanceProps, ChoiceInputs } from "./types";
import { cn, Text } from "@reintersect/ui-react-native";
import { Array } from "effect";
import { Check } from "lucide-react-native";
import { View } from "react-native";
import { BlockLabel } from "@/components/blocks/core/BlockLabel";
import { ShowMoreHostContext, useShowMoreHost } from "@/components/blocks/core/ShowMore";
import { Icon } from "@/components/native/Icon";
import { useTheme } from "@/hooks/useTheme";
import { ChoicePressable, choiceCountText } from "./ChoiceOption";
import { Facepile } from "./Facepile";
import { FieldDescription } from "./Field";

interface ChoiceMarkProps {
  readonly multiple: boolean;
  readonly checked: boolean;
  readonly enabled: boolean;
}

const MARK_CLASS = {
  checked: {
    enabled: "border-foreground bg-foreground",
    disabled: "border-foreground/55 bg-foreground/55",
  },
  unchecked: { enabled: "border-foreground/35", disabled: "border-foreground/20" },
} as const;

const ChoiceMark = ({ multiple, checked, enabled }: ChoiceMarkProps) => {
  const theme = useTheme();

  return (
    <View
      className={cn(
        "size-4 shrink-0 items-center justify-center border",
        multiple ? "rounded-[4px]" : "rounded-full",
        MARK_CLASS[checked ? "checked" : "unchecked"][enabled ? "enabled" : "disabled"],
      )}
    >
      {checked && multiple ? (
        <Icon icon={Check} size={12} color={theme.background} strokeWidth={3} />
      ) : null}
      {checked && !multiple ? <View className="size-1.5 rounded-full bg-background" /> : null}
    </View>
  );
};

interface RowResultProps {
  readonly result: ChoiceResult;
  readonly emphasised: boolean;
}

const RowFill = ({ result, emphasised }: RowResultProps) => (
  <View
    pointerEvents="none"
    className={cn("absolute inset-0", emphasised ? "bg-foreground/[0.1]" : "bg-foreground/[0.06]")}
    style={{ transform: [{ scaleX: result.fill }], transformOrigin: "left" }}
  />
);

const RowCount = ({ result, emphasised }: RowResultProps) => (
  <View className="shrink-0 flex-row items-center">
    <Facepile voters={result.voters} />
    <Text
      className={cn(
        "text-[13px] tabular-nums",
        emphasised ? "text-foreground/85" : "text-muted-foreground",
      )}
    >
      {choiceCountText(result)}
    </Text>
  </View>
);

interface ChoiceRowProps {
  readonly option: ChoiceOptionView;
  readonly checked: boolean;
  readonly inputs: ChoiceInputs | undefined;
}

const ChoiceRow = ({ option, checked, inputs }: ChoiceRowProps) => {
  const leading = option.result?.leading === true;
  const emphasised = checked || leading;
  const { host, toggle } = useShowMoreHost();

  return (
    <View className="min-w-0 overflow-hidden rounded-lg bg-foreground/[0.04]">
      {option.result ? <RowFill result={option.result} emphasised={emphasised} /> : null}
      {checked ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 rounded-lg border border-foreground/20"
        />
      ) : null}
      <ShowMoreHostContext value={host}>
        <ChoicePressable
          option={option}
          checked={checked}
          inputs={inputs}
          className={cn(
            "min-h-11 flex-row items-center gap-3 px-3 py-2",
            inputs?.enabled && "active:bg-foreground/[0.07]",
          )}
        >
          {inputs ? (
            <ChoiceMark multiple={inputs.multiple} checked={checked} enabled={inputs.enabled} />
          ) : null}
          <View className="min-w-0 flex-1 gap-0.5">
            <BlockLabel
              labelRole="option"
              text={option.label}
              boxClassName="min-w-0"
              className={cn("text-foreground text-sm", leading && "font-medium")}
            />
            {option.description ? <FieldDescription text={option.description} /> : null}
          </View>
          {option.result ? <RowCount result={option.result} emphasised={emphasised} /> : null}
        </ChoicePressable>
      </ShowMoreHostContext>
      {toggle === null ? null : (
        <View className={cn("-mt-1.5 pr-3 pb-2", inputs ? "pl-10" : "pl-3")}>{toggle}</View>
      )}
    </View>
  );
};

export const ChoiceList = ({ options, selected, inputs }: ChoiceAppearanceProps) => (
  <View className="min-w-0 gap-1.5">
    {options.map((option) => (
      <ChoiceRow
        key={option.value}
        option={option}
        checked={Array.contains(selected, option.value)}
        inputs={inputs}
      />
    ))}
  </View>
);
