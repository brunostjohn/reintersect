import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
  createCommentClientMutators,
  createMemberClientMutators,
  createTeamClientMutators,
  createTeamMemberClientMutators,
  createOrgClientMutators,
  createNotificationsClientMutators,
  createSearchClientMutators,
} from "./client";
import { convertToClientFunctionMutators } from "./effectHelpers";
import type { Effect } from "effect";

type TransformEffectTypes<T> =
  T extends Effect.Effect<infer A, any, any>
    ? A
    : T extends (...args: infer Args) => infer Return
      ? Return extends Effect.Effect<any, any, any>
        ? T
        : Args extends [any, ...infer Rest]
          ? (...args: Rest) => TransformEffectTypes<Return>
          : (...args: Args) => TransformEffectTypes<Return>
      : T extends readonly (infer U)[]
        ? readonly TransformEffectTypes<U>[]
        : T extends (infer U)[]
          ? TransformEffectTypes<U>[]
          : T extends object
            ? {
                [K in keyof T]: TransformEffectTypes<T[K]>;
              }
            : T;

const __createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
  ...createCommentClientMutators(session),
  ...createMemberClientMutators(session),
  ...createTeamClientMutators(session),
  ...createTeamMemberClientMutators(session),
  ...createOrgClientMutators(session),
  ...createNotificationsClientMutators(session),
  ...createSearchClientMutators(session),
});

export type ClientMutators = TransformEffectTypes<ReturnType<typeof __createClientMutators>>;

export const createClientMutators = (session: SessionContext) =>
  convertToClientFunctionMutators(__createClientMutators(session));
