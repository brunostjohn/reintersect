import type {
  AppInvocationMessageBody,
  AppInvocationPresentation,
  AppInvocationRow,
} from "./types";
import { ReintersectAppNoticeSchema } from "@reintersect/api/apps";
import { m } from "@reintersect/copy/messages";
import { Match, Option, Schema } from "effect";
import { failureDetail, privateDocumentOf } from "./appInvocationText";

export const invocationNoticeOf = (value: unknown) =>
  Schema.decodeUnknownOption(ReintersectAppNoticeSchema)(value);

const hasPrivateBody = ({ visibility, privateContent, blocks }: AppInvocationRow) =>
  visibility === "Private" &&
  (Option.isSome(privateDocumentOf(privateContent)) || (blocks?.length ?? 0) > 0);

const answeredPresentation = (invocation: AppInvocationRow): AppInvocationPresentation => {
  const notice = invocationNoticeOf(invocation.notice);

  if (hasPrivateBody(invocation) || Option.isNone(notice)) return { kind: "answer" };

  return { kind: "notice", notice: notice.value };
};

export const invocationPresentation = (invocation: AppInvocationRow) =>
  Match.value(invocation.status).pipe(
    Match.withReturnType<AppInvocationPresentation>(),
    Match.when(Match.is("Running", "Deferred"), () => ({ kind: "pending" })),
    Match.when("Failed", () => ({ kind: "answer" })),
    Match.when("Answered", () => answeredPresentation(invocation)),
    Match.exhaustive,
  );

export const isBoardInvocation = (invocation: AppInvocationRow) =>
  invocationPresentation(invocation).kind !== "answer" ||
  invocation.status === "Failed" ||
  hasPrivateBody(invocation);

export const isPendingInvocation = ({ status }: Pick<AppInvocationRow, "status">) =>
  status === "Running" || status === "Deferred";

interface MessageBodyOptions {
  readonly invocation: AppInvocationRow;
  readonly app: string;
  readonly label: string;
}

const failedBody = ({ invocation, app, label }: MessageBodyOptions): AppInvocationMessageBody => ({
  kind: "failed",
  notice: {
    tone: Option.match(invocationNoticeOf(invocation.notice), {
      onNone: () => "danger" as const,
      onSome: ({ tone }) => tone,
    }),
    text: failureDetail(invocation, app) ?? m.app_invocations_failed_title({ app, command: label }),
  },
});

const answeredBody = (invocation: AppInvocationRow): AppInvocationMessageBody =>
  Option.match(invocationNoticeOf(invocation.notice), {
    onNone: () => ({ kind: "private", notice: null }),
    onSome: (notice) =>
      hasPrivateBody(invocation) ? { kind: "private", notice } : { kind: "notice", notice },
  });

export const invocationMessageBody = (options: MessageBodyOptions) =>
  Match.value(options.invocation.status).pipe(
    Match.withReturnType<AppInvocationMessageBody>(),
    Match.when(Match.is("Running", "Deferred"), () => ({ kind: "thinking" })),
    Match.when("Failed", () => failedBody(options)),
    Match.when("Answered", () => answeredBody(options.invocation)),
    Match.exhaustive,
  );
