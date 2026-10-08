import type { DecisionResourceStatement } from "@/components/posts/decisionResourceStatements";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { ScrollView, View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";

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
  <GlassSheet open={open} onClose={onClose} testID="decisionStatementsSheet">
    <ScrollView>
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
      {statements.length === 0 ? (
        <Text className="px-4 pt-2 text-[15px] text-muted-foreground leading-5">
          {m.circles_decision_resource_no_statements()}
        </Text>
      ) : (
        statements.map((statement, index) => (
          <View
            key={`${statement.sourcesKey}:${statement.offset}`}
            testID="decisionStatementRow"
            className={index > 0 ? "mx-4 border-border border-t py-3" : "mx-4 py-3"}
          >
            <Text className="text-[15px] text-foreground leading-[21px]">
              {statement.text.trim()}
            </Text>
          </View>
        ))
      )}
    </ScrollView>
  </GlassSheet>
);
