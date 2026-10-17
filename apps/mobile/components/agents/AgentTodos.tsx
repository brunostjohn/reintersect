import { m } from "@reintersect/copy/messages";
import { ChevronUp, ListTodo } from "lucide-react-native";
import { useState } from "react";
import { Keyboard } from "react-native";
import { AgentStripBar } from "@/components/agents/AgentStrip";
import { AgentTodosSheet } from "@/components/agents/AgentTodosSheet";
import { todosFromConversationRow } from "@/components/agents/conversationTodos";
import { Presence } from "@/components/native/Presence";
import { haptics } from "@/lib/haptics";

export interface AgentTodosProps {
  todos: unknown;
}

export const AgentTodos = ({ todos: stored }: AgentTodosProps) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const todos = todosFromConversationRow({ todos: stored });
  const completed = todos.filter((todo) => todo.status === "completed");
  const open = todos.filter((todo) => todo.status !== "completed");
  const current = open.find((todo) => todo.status === "in_progress") ?? open[0];
  const summary = `${m.agents_queue_section_todos()}, ${m.agents_activity_todo_progress({
    completed: completed.length,
    total: todos.length,
  })}`;
  const bar =
    todos.length > 0
      ? {
          title: `${m.agents_queue_section_todos()} · ${completed.length}/${todos.length}`,
          preview: current?.title,
          accessibilityLabel: current ? `${summary} ${current.title}` : summary,
        }
      : null;
  if (sheetOpen && todos.length === 0) setSheetOpen(false);

  return (
    <>
      <Presence value={bar} variant="glass">
        {(shown) => (
          <AgentStripBar
            testID="agentTodosStrip"
            icon={ListTodo}
            title={shown.title}
            preview={shown.preview}
            chevron={ChevronUp}
            accessibilityLabel={shown.accessibilityLabel}
            onPress={() => {
              haptics.tap();
              Keyboard.dismiss();
              setSheetOpen(true);
            }}
          />
        )}
      </Presence>
      <AgentTodosSheet
        open={sheetOpen}
        todos={[...open, ...completed]}
        completed={completed.length}
        onClose={() => setSheetOpen(false)}
      />
    </>
  );
};
