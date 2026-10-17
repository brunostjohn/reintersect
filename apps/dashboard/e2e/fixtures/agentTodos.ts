import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
  ensureConversationStateSql,
} from "@reintersect/database/turnState";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });
const prisma = new PrismaClient({ adapter });

export interface AgentConversationTodoSeed {
  id: string;
  title: string;
  description?: string;
  status: "pending" | "in_progress" | "completed";
}

export const setConversationTodos = async (
  conversationId: string,
  todos: ReadonlyArray<AgentConversationTodoSeed>,
) => {
  await prisma.$queryRaw(ensureConversationStateSql([conversationId]));

  return prisma.memberAgentConversationState.update({
    where: { id: conversationId },
    data: { todos: [...todos] },
  });
};

export const getConversationTodos = async (conversationId: string) => {
  const conversation = await prisma.memberAgentConversation.findUniqueOrThrow({
    where: { id: conversationId },
    select: conversationTurnStateSelect,
  });

  return conversationTurnState(conversation).todos;
};
