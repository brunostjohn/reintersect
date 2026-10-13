import type { ProducedMemoryView } from "#evals/memory/extraction/assertionSupport";
import type { MemoryEvalFixture } from "#evals/memory/extraction/types";
import { scopeHandleKey } from "@reintersect/agent-memory";
import { Array } from "effect";

const JUDGE_MESSAGE_MAX_CHARS = 1200;

const clip = (text: string) =>
  text.length <= JUDGE_MESSAGE_MAX_CHARS ? text : `${text.slice(0, JUDGE_MESSAGE_MAX_CHARS)} […]`;

export interface MemoryJudgePayloadOptions {
  readonly fixture: Pick<MemoryEvalFixture, "gold" | "source">;
  readonly produced: ReadonlyArray<ProducedMemoryView>;
}

export const memoryJudgePayload = ({ fixture, produced }: MemoryJudgePayloadOptions) => ({
  people: Array.map(fixture.source.people, ({ handle, name }) => ({ handle, name })),
  messages: Array.map(fixture.source.newMessages, (message) => ({
    handle: message.handle,
    from: message.from,
    role: message.role,
    observedOn: message.observedOn,
    context: message.context,
    text: clip(message.text),
  })),
  gold: Array.map(fixture.gold.memories, (memory) => ({
    id: memory.id,
    text: memory.text,
    kind: memory.kind,
    salience: memory.salience,
    scope: scopeHandleKey(memory.scope),
    entities: Array.map(memory.entities, (entity) => entity.name),
  })),
  produced: Array.map(produced, (memory) => ({
    index: memory.index,
    text: memory.text,
    kind: memory.kind,
    scope: memory.scopeKey,
  })),
});
