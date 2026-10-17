import type { JSONContent } from "@tiptap/core";
import type { InstalledIntegrationApp } from "$lib/components/editor/adapters/types";
import type { AppInvocationBlockRow, AppInvocationKind, AppInvocationRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, Predicate } from "effect";

export const SLOW_ANSWER_MS = 10_000;

export const commandLabel = (name: string) => `/${name}`;

interface InvocationLabelOptions {
  readonly kind: AppInvocationKind;
  readonly name: string;
  readonly label: string | null | undefined;
  readonly app: Option.Option<InstalledIntegrationApp>;
}

export const invocationLabel = ({ kind, name, label, app }: InvocationLabelOptions) =>
  kind === "Command"
    ? commandLabel(name)
    : Option.fromNullable(label).pipe(
        Option.orElse(() =>
          app.pipe(
            Option.flatMap(({ manifest }) => manifest),
            Option.flatMap(({ messageActions }) =>
              Array.findFirst(messageActions, ({ id }) => id === name),
            ),
            Option.map((action) => action.label),
          ),
        ),
        Option.getOrElse(() => name),
      );

interface LineTextOptions {
  readonly invocation: Pick<AppInvocationRow, "kind" | "name" | "status">;
  readonly app: string;
  readonly waited: boolean;
}

export const lineText = ({ invocation, app, waited }: LineTextOptions) => {
  if (invocation.status === "Deferred") return m.app_invocations_line_deferred({ app });
  if (waited) return m.app_invocations_line_waiting({ app });

  return invocation.kind === "Command"
    ? m.app_invocations_line_used({ command: commandLabel(invocation.name) })
    : m.app_invocations_line_sent({ app });
};

export const thinkingText = (app: string, waited: boolean) =>
  waited ? m.app_invocations_line_waiting({ app }) : m.app_invocations_thinking({ app });

export const failureDetail = (
  { failureMessage, failureReason }: Pick<AppInvocationRow, "failureMessage" | "failureReason">,
  app: string,
) =>
  failureMessage ??
  Match.value(failureReason).pipe(
    Match.when("timeout", () => m.app_invocations_failed_timeout({ app })),
    Match.when("unreachable", () => m.app_invocations_failed_unreachable({ app })),
    Match.when("dev_offline", () => m.app_invocations_failed_dev_offline({ app })),
    Match.orElse(() => undefined),
  );

const isDocument = (value: unknown): value is JSONContent =>
  Predicate.isRecord(value) && value.type === "doc";

export const privateDocumentOf = (value: unknown) => Option.liftPredicate(value, isDocument);

export const invocationBlockAttrs = (block: AppInvocationBlockRow, title: string) => ({
  blockId: block.id,
  appId: block.appId,
  blockType: block.blockType,
  title,
  summary: block.summary.trim() === "" ? title : block.summary,
});
