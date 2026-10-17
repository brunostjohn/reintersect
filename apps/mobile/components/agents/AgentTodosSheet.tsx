import type { LucideIcon } from "lucide-react-native";
import type {
  ConversationTodo,
  ConversationTodoStatus,
} from "@/components/agents/conversationTodos";
import type { IconTone } from "@/components/native/Icon";
import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Circle, CircleCheck, CircleDot } from "lucide-react-native";
import { View } from "react-native";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";

interface TodoStatusStyle {
  icon: LucideIcon;
  tone: IconTone;
  label: () => string;
}

const STATUS_STYLES: Record<ConversationTodoStatus, TodoStatusStyle> = {
  completed: { icon: CircleCheck, tone: "secondary", label: m.common_actions_done },
  in_progress: { icon: CircleDot, tone: "label", label: m.agents_queue_todo_in_progress },
  pending: { icon: Circle, tone: "tertiary", label: m.agents_queue_todo_pending },
};

const SHEET_DETENTS = ["medium", "large"] as const;

const LIST_CONTENT_STYLE = { paddingBottom: 16 } as const;

const ROW_ESTIMATE = 40;

export interface AgentTodosSheetProps {
  open: boolean;
  todos: readonly ConversationTodo[];
  completed: number;
  onClose: () => void;
}

export const AgentTodosSheet = ({ open, todos, completed, onClose }: AgentTodosSheetProps) => (
  <GlassSheet open={open} onClose={onClose} detents={SHEET_DETENTS} testID="agentTodosSheet">
    <LegendList
      data={todos}
      extraData={todos}
      keyExtractor={(todo) => todo.id}
      estimatedItemSize={ROW_ESTIMATE}
      recycleItems
      contentContainerStyle={LIST_CONTENT_STYLE}
      ListHeaderComponent={
        <View className="flex-row items-baseline gap-2 px-4 pb-1">
          <Text accessibilityRole="header" className="min-w-0 shrink font-semibold text-headline">
            {m.agents_queue_section_todos()}
          </Text>
          <Text
            accessibilityLabel={m.agents_activity_todo_progress({ completed, total: todos.length })}
            className="ml-auto shrink-0 text-footnote text-muted-foreground tabular-nums"
          >
            {`${completed}/${todos.length}`}
          </Text>
        </View>
      }
      renderItem={({ item: todo }) => (
        <View
          testID="agentTodoRow"
          accessible
          accessibilityLabel={`${STATUS_STYLES[todo.status].label()}. ${todo.title}`}
          className="flex-row gap-2.5 px-4 py-2"
        >
          <View className="pt-0.5">
            <Icon
              icon={STATUS_STYLES[todo.status].icon}
              size={16}
              tone={STATUS_STYLES[todo.status].tone}
            />
          </View>
          <View className="min-w-0 flex-1">
            <Text
              className={
                todo.status === "completed"
                  ? "text-muted-foreground text-subhead line-through"
                  : "text-subhead"
              }
            >
              {todo.title}
            </Text>
            {todo.description ? (
              <Text className="text-footnote text-muted-foreground">{todo.description}</Text>
            ) : null}
          </View>
        </View>
      )}
    />
  </GlassSheet>
);
