import type { MemoryInput, ReferenceTarget, SearchObjectInput } from "#client/inputTypes";
import type { Session } from "./state";
import { Effect } from "effect";
import { recordPush } from "./state";

const upsert = (session: Session) => (input: SearchObjectInput) =>
  recordPush(session.state, {
    operation: "searchObjects.upsert",
    reference: { kind: input.kind, externalId: input.externalId },
    title: input.title,
    url: input.url,
    subtitle: input.subtitle,
    body: input.body,
    updatedAt: input.updatedAt,
    visibility: input.visibility,
  }).pipe(
    Effect.as({
      kind: input.kind,
      externalId: input.externalId,
      title: input.title,
      url: input.url,
      subtitle: input.subtitle ?? null,
      updatedAt: input.updatedAt,
      visibility: input.visibility,
      applied: true,
    }),
  );

const remove = (session: Session) => (target: ReferenceTarget) =>
  recordPush(session.state, {
    operation: "searchObjects.remove",
    reference: { kind: target.kind, externalId: target.externalId },
  });

const create = (session: Session) => (input: MemoryInput) =>
  recordPush(session.state, {
    operation: "memories.create",
    text: input.text,
    circleId: input.circleId,
    aboutMemberId: input.about?.memberId,
    source: input.source,
  });

export const fakeKnowledgeOperations = (session: Session) => ({
  searchObjects: { upsert: upsert(session), remove: remove(session) },
  memories: { create: create(session) },
});
