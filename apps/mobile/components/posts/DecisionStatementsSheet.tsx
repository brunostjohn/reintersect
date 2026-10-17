import type { DecisionResourceStatement } from "@/components/posts/decisionResourceStatements";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";

const SHEET_DETENTS = ["medium", "large"] as const;

const LIST_CONTENT_STYLE = { paddingBottom: 16 } as const;

const ROW_ESTIMATE = 64;

export interface DecisionStatementsSheetProps {
  open: boolean;
  statements: readonly DecisionResourceStatement[];
  onClose: () => void;
}

export const DecisionStatementsSheet = ({
  open,
  statements,
  onClose,
}: DecisionStatementsSheetProps) => (
  <GlassSheet
    open={open}
    onClose={onClose}
    detents={SHEET_DETENTS}
    testID="decisionStatementsSheet"
  >
    <LegendList
      data={statements}
      extraData={statements}
      keyExtractor={(statement) => `${statement.sourcesKey}:${statement.offset}`}
      estimatedItemSize={ROW_ESTIMATE}
      recycleItems
      contentContainerStyle={LIST_CONTENT_STYLE}
      ListHeaderComponent={
        <View className="flex-row items-baseline gap-2 px-4 pb-1">
          <Text accessibilityRole="header" className="min-w-0 shrink font-semibold text-headline">
            {m.circles_decision_resource_statements()}
          </Text>
          {statements.length > 0 ? (
            <Text className="ml-auto shrink-0 text-footnote text-muted-foreground tabular-nums">
              {m.circles_decision_resource_statements_count({ count: statements.length })}
            </Text>
          ) : null}
        </View>
      }
      ListEmptyComponent={
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-5">
          {m.circles_decision_resource_no_statements()}
        </Text>
      }
      renderItem={({ item, index }) => (
        <View
          testID="decisionStatementRow"
          className={index > 0 ? "mx-4 border-border border-t py-3" : "mx-4 py-3"}
        >
          <Text className="text-[15px] text-foreground leading-[21px]">{item.text.trim()}</Text>
        </View>
      )}
    />
  </GlassSheet>
);
