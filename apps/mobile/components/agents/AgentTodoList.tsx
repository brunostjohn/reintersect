import { Text } from "@reintersect/ui-react-native";
import { Circle, CircleCheck, CircleDot } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";

interface TodoItem {
  readonly content: string;
  readonly status: "pending" | "in_progress" | "completed";
}

const STATUS_ICONS = { pending: Circle, in_progress: CircleDot, completed: CircleCheck } as const;

export const AgentTodoList = ({ todos }: { todos: readonly TodoItem[] }) =>
  todos.length === 0 ? null : (
    <View className="gap-1.5">
      {todos.map((todo, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: todo rows have no stable id
        <View key={index} className="flex-row items-start gap-2">
          <View className="h-5 justify-center">
            <Icon icon={STATUS_ICONS[todo.status]} size={14} tone="secondary" />
          </View>
          <Text
            className={
              todo.status === "completed"
                ? "shrink text-muted-foreground text-subhead line-through"
                : "shrink text-foreground text-subhead"
            }
          >
            {todo.content}
          </Text>
        </View>
      ))}
    </View>
  );
