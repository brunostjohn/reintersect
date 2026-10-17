import type { MemberSource } from "$lib/components/circleChat/rowSources";
import type { AppInvocationKind, AppInvocationRow, AppInvokedBy } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Option, pipe } from "effect";
import { memberAuthor } from "$lib/components/circleChat/rowLabels";
import { actorIdentity } from "$lib/identity/actorIdentity";

export interface InvokedBySource {
  readonly id: string;
  readonly kind: AppInvocationKind;
  readonly name: string;
  readonly label?: string | null;
  readonly installId: string;
  readonly optionsSummary?: string | null;
  readonly invokerMemberId: string;
  readonly invoker?: MemberSource | null | undefined;
  readonly targetCommentId?: string | null;
  readonly targetMessageId?: string | null;
}

export const invokedBy = (source: InvokedBySource, viewerId: string): AppInvokedBy => ({
  invocationId: source.id,
  kind: source.kind,
  name: source.name,
  label: source.label ?? null,
  installId: source.installId,
  optionsSummary: source.optionsSummary ?? null,
  invoker: memberAuthor(source.invoker, { memberId: source.invokerMemberId, viewerId }),
  targetMessageId:
    source.kind === "MessageAction"
      ? (source.targetCommentId ?? source.targetMessageId ?? null)
      : null,
});

export const invokedByOf = (source: InvokedBySource | null | undefined, viewerId: string) =>
  pipe(
    Option.fromNullable(source),
    Option.map((found) => invokedBy(found, viewerId)),
    Option.getOrNull,
  );

interface AnswerSource {
  readonly appInvocationResult?: { readonly id: string } | null | undefined;
}

export const answeredInvocationIds = (sources: ReadonlyArray<AnswerSource | null | undefined>) =>
  new Set(
    Array.filterMap(sources, (source) => Option.fromNullable(source?.appInvocationResult?.id)),
  );

export const invocationAppIdentity = ({ installId, appId, app }: AppInvocationRow) =>
  actorIdentity(
    {
      id: installId,
      kind: "app",
      appInstall: {
        app: {
          id: app?.id ?? appId ?? installId,
          name: app?.name ?? m.chat_app_actions_unknown_app(),
          iconAssetId: app?.iconAssetId ?? null,
        },
      },
    },
    { fallbackId: installId },
  );
