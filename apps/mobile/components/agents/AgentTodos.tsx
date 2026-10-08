import type { LucideIcon } from "lucide-react-native";
import type { ConversationTodoStatus } from "@/components/agents/conversationTodos";
import type { IconTone } from "@/components/native/Icon";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Circle, CircleCheck, CircleDot, ListTodo } from "lucide-react-native";
import { View } from "react-native";
import { AgentStrip } from "@/components/agents/AgentStrip";
import { todosFromConversationRow } from "@/components/agents/conversationTodos";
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

export interface AgentTodosProps {
  todos: unknown;
}

export const AgentTodos = ({ todos: stored }: AgentTodosProps) => {
  const todos = todosFromConversationRow({ todos: stored });
  if (todos.length === 0) return null;

  const completed = todos.filter((todo) => todo.status === "completed");
  const open = todos.filter((todo) => todo.status !== "completed");
  const current = open.find((todo) => todo.status === "in_progress") ?? open[0];

  return (
    <AgentStrip
      testID="agentTodosStrip"
      icon={ListTodo}
      title={`${m.agents_queue_section_todos()} · ${completed.length}/${todos.length}`}
      preview={current?.title}
    >
      {[...open, ...completed].map((todo) => (
        <View
          key={todo.id}
          accessible
          accessibilityLabel={`${STATUS_STYLES[todo.status].label()}. ${todo.title}`}
          className="flex-row gap-2.5 py-0.5"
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
      ))}
    </AgentStrip>
  );
};
