import type { MemorySubject } from "#schema/index";
import {
  AGENT_MEMORY_CURRENT_WHERE,
  agentMemoryAccessibleBy,
  PrismaService,
} from "@reintersect/database";
import { Effect } from "effect";
import { scopeKey } from "#schema/index";
import { ANSWER_STYLE_TAG } from "./rows";

const MEMORY_ANSWER_STYLE_LIMIT = 6;

export interface ListAnswerStyleOptions {
  readonly subject: MemorySubject;
}

export const listAnswerStyle = Effect.fn("agentMemory.answerStyle.list")(function* ({
  subject,
}: ListAnswerStyleOptions) {
  const db = yield* PrismaService;

  return yield* db.agentMemory.findMany({
    where: {
      ...AGENT_MEMORY_CURRENT_WHERE,
      scopeKey: scopeKey({
        kind: "member",
        organizationId: subject.orgId,
        memberId: subject.memberId,
      }),
      tag: ANSWER_STYLE_TAG,
      AND: [agentMemoryAccessibleBy(subject)],
    },
    select: { id: true, text: true },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MEMORY_ANSWER_STYLE_LIMIT,
  });
});
