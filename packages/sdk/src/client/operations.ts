import type { DecodedAnswer } from "#app/answers";
import type {
  AppReplyInput,
  InvocationRespondPayload,
  InvocationUpdatePayload,
  MemoryInput,
  NotificationInput,
  ReferencePushInput,
  ReferenceTarget,
  SearchObjectInput,
} from "./inputTypes";
import type { AppClientContext, RuntimeAppClient } from "./types";
import { Effect, Struct } from "effect";
import { wireAnswer } from "#app/answers";
import { sendAppStreamEvent } from "#streamEvents";
import { prepareUploadFreeDocument } from "./documents";
import { appRequest } from "./request";
import { jsonObject } from "./state";
import { withTarget } from "./targets";

type Operations = Omit<RuntimeAppClient<"effect">, "blocks">;

const wiredAnswer = (context: AppClientContext, answer: DecodedAnswer) =>
  wireAnswer({
    answer,
    family: context.family,
    block: ({ type, props }) =>
      Effect.map(jsonObject(props, "block.props"), (object) => ({ type, props: object })),
  });

export const makeOperations = (context: AppClientContext) =>
  ({
    references: {
      push: Effect.fn("ReintersectAppClient.references.push")((input: ReferencePushInput) =>
        appRequest(context, {
          group: "references",
          operation: "references.push",
          send: (client) =>
            client.push({
              payload: {
                kind: input.kind,
                externalId: input.externalId,
                fields: input.fields,
                version: input.version,
              },
            }),
        }),
      ),
      revalidate: Effect.fn("ReintersectAppClient.references.revalidate")(
        (target: ReferenceTarget) =>
          appRequest(context, {
            group: "references",
            operation: "references.revalidate",
            send: (client) =>
              client.revalidate({
                payload: { kind: target.kind, externalId: target.externalId },
              }),
          }),
      ),
    },
    notifications: {
      send: Effect.fn("ReintersectAppClient.notifications.send")((input: NotificationInput) =>
        appRequest(context, {
          group: "notifications",
          operation: "notifications.send",
          send: (client) =>
            client.send({
              payload: {
                memberId: input.memberId,
                text: input.text,
                ...(input.link === undefined ? {} : { link: input.link }),
              },
            }),
        }),
      ),
    },
    replies: {
      create: Effect.fn("ReintersectAppClient.replies.create")(function* (input: AppReplyInput) {
        const content = yield* prepareUploadFreeDocument(input.content, {
          family: context.family,
        });

        return yield* appRequest(context, {
          group: "replies",
          operation: "replies.create",
          send: (client) => client.create(withTarget(input, { content })),
        });
      }),
    },
    invocations: {
      respond: Effect.fn("ReintersectAppClient.invocations.respond")(function* (
        input: InvocationRespondPayload,
      ) {
        const answer = yield* wiredAnswer(context, input.answer);
        const streamed = input.streaming === true ? { ...answer, streaming: true } : answer;

        return yield* appRequest(context, {
          group: "invocations",
          operation: "invocations.respond",
          send: (client) =>
            client.respond({
              payload: { interactionToken: input.interactionToken, answer: streamed },
            }),
        });
      }),
      update: Effect.fn("ReintersectAppClient.invocations.update")(function* (
        input: InvocationUpdatePayload,
      ) {
        const answer = yield* wiredAnswer(context, input.answer);

        return yield* appRequest(context, {
          group: "invocations",
          operation: "invocations.update",
          send: (client) =>
            client.update({
              payload: {
                interactionToken: input.interactionToken,
                answer,
                ...(input.final === undefined ? {} : { final: input.final }),
              },
            }),
        });
      }),
    },
    streams: { sendEvent: sendAppStreamEvent(context) },
    searchObjects: {
      upsert: Effect.fn("ReintersectAppClient.searchObjects.upsert")((input: SearchObjectInput) =>
        appRequest(context, {
          group: "searchObjects",
          operation: "searchObjects.upsert",
          send: (client) =>
            client.upsert({
              payload: {
                ...Struct.pick(
                  input,
                  "kind",
                  "externalId",
                  "title",
                  "url",
                  "subtitle",
                  "body",
                  "updatedAt",
                ),
                visibility:
                  input.visibility === "workspace"
                    ? input.visibility
                    : Struct.pick(input.visibility, "circleIds"),
              },
            }),
        }),
      ),
      remove: Effect.fn("ReintersectAppClient.searchObjects.remove")((target: ReferenceTarget) =>
        appRequest(context, {
          group: "searchObjects",
          operation: "searchObjects.remove",
          send: (client) =>
            client.remove({ path: { kind: target.kind, externalId: target.externalId } }),
        }),
      ),
    },
    memories: {
      create: Effect.fn("ReintersectAppClient.memories.create")((input: MemoryInput) =>
        appRequest(context, {
          group: "memories",
          operation: "memories.create",
          send: (client) =>
            client.create({
              payload: {
                ...Struct.pick(input, "text", "circleId"),
                ...(input.about === undefined
                  ? {}
                  : { about: Struct.pick(input.about, "memberId") }),
                ...(input.source === undefined
                  ? {}
                  : { source: Struct.pick(input.source, "url", "title") }),
              },
            }),
        }),
      ),
    },
  }) satisfies Operations;
