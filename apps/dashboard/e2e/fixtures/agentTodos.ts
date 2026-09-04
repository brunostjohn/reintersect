import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export interface AgentConversationTodoSeed {
  id: string;
  title: string;
  description?: string;
  status: "pending" | "in_progress" | "completed";
}

export const setConversationTodos = (
  conversationId: string,
  todos: ReadonlyArray<AgentConversationTodoSeed>,
) =>
  prisma.memberAgentConversation.update({
    where: { id: conversationId },
    data: { todos: [...todos] },
  });

export const getConversationTodos = async (conversationId: string) => {
  const conversation = await prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: { todos: true },
  });

  return conversation.todos;
};
