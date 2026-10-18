import type { IntegrationCommandValue, IntegrationInsertTarget } from "@reintersect/tiptap-svelte";
import type { AppCommandSurface, AppInvocationRow } from "./types";
import { ReintersectAppCommandOptionValueSchema } from "@reintersect/api/apps";
import { Array, Option, Schema } from "effect";

export interface AppCommandRerun {
  readonly installId: string;
  readonly command: string;
  readonly options: Readonly<Record<string, IntegrationCommandValue>>;
}

type RestoreCommand = (rerun: AppCommandRerun) => void;

const RerunOptionsSchema = Schema.Record({
  key: Schema.String,
  value: ReintersectAppCommandOptionValueSchema,
});

const composers = new Map<string, RestoreCommand>();

export const commandSurfaceOf = (target: IntegrationInsertTarget): AppCommandSurface =>
  target.kind === "circle"
    ? { kind: "circle", circleId: target.circleId, conversationId: target.conversationId ?? null }
    : { kind: "dm", partnerMemberId: target.memberId };

const surfaceKey = (surface: AppCommandSurface) =>
  surface.kind === "circle"
    ? `circle:${surface.circleId}:${surface.conversationId ?? ""}`
    : `dm:${surface.partnerMemberId}`;

export const sameCommandSurface = (left: AppCommandSurface, right: AppCommandSurface) =>
  surfaceKey(left) === surfaceKey(right);

const invocationKeys = ({ teamId, postId, partnerMemberId }: AppInvocationRow) =>
  Array.dedupe(
    Array.getSomes([
      Option.map(Option.fromNullable(partnerMemberId), (memberId) => `dm:${memberId}`),
      Option.map(Option.fromNullable(teamId), (circleId) => `circle:${circleId}:${postId ?? ""}`),
      Option.map(Option.fromNullable(teamId), (circleId) => `circle:${circleId}:`),
    ]),
  );

export const registerCommandComposer = (surface: AppCommandSurface, restore: RestoreCommand) => {
  const key = surfaceKey(surface);

  composers.set(key, restore);

  return () => {
    if (composers.get(key) === restore) composers.delete(key);
  };
};

export const rerunOf = (invocation: AppInvocationRow) =>
  Option.map(
    Schema.decodeUnknownOption(RerunOptionsSchema)(invocation.options ?? {}),
    (options): AppCommandRerun => ({
      installId: invocation.installId,
      command: invocation.name,
      options,
    }),
  );

const composerFor = (invocation: AppInvocationRow) =>
  Array.findFirst(invocationKeys(invocation), (key) => Option.fromNullable(composers.get(key)));

export const rerunAppCommand = (invocation: AppInvocationRow) =>
  Option.match(Option.all([composerFor(invocation), rerunOf(invocation)]), {
    onNone: () => false,
    onSome: ([restore, rerun]) => {
      restore(rerun);

      return true;
    },
  });

export const canRerun = (invocation: AppInvocationRow) =>
  invocation.kind === "Command" && Option.isSome(rerunOf(invocation));
