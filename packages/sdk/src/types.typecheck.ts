import type { ReintersectApiUnknownError } from "./api";
import type { ReintersectIdentityWhoamiError } from "./errorTypes";
import type * as PublicSdkTypes from "./index";
import type { ReintersectService } from "./service";
import type { ReintersectAsyncClient } from "./types";

type PublicAsyncSdkValues = typeof import("./index");
type PublicEffectSdkValues = typeof import("./effect");
type AssertFalse<Value extends false> = Value;
type AssertTrue<Value extends true> = Value;

export type MakeReintersectLayerMustRemainPrivate = AssertFalse<
  "makeReintersectLayer" extends keyof PublicEffectSdkValues ? true : false
>;
export type ReintersectApiMustRemainPrivate = AssertFalse<
  "ReintersectApi" extends keyof PublicAsyncSdkValues ? true : false
>;
export type EffectClientMustNotLeakFromAsyncEntrypoint = AssertFalse<
  "ReintersectClient" extends keyof PublicAsyncSdkValues ? true : false
>;
export type AsyncClientMustNotLeakFromEffectEntrypoint = AssertFalse<
  "createReintersectClient" extends keyof PublicEffectSdkValues ? true : false
>;
export type UnknownApiErrorMustBeAsyncPublic = AssertTrue<
  "ReintersectApiUnknownError" extends keyof PublicAsyncSdkValues ? true : false
>;
export type UnknownApiErrorMustBeEffectPublic = AssertTrue<
  "ReintersectApiUnknownError" extends keyof PublicEffectSdkValues ? true : false
>;
export type UnknownApiErrorMustBeEndpointFailure = AssertTrue<
  ReintersectApiUnknownError extends ReintersectIdentityWhoamiError ? true : false
>;
// @ts-expect-error Asset orchestration types are implementation details.
export type ReintersectPendingAssetMustRemainPrivate = PublicSdkTypes.ReintersectPendingAsset;

type EffectCreateOptions = NonNullable<Parameters<ReintersectService["replies"]["create"]>[1]>;
type EffectUpdateOptions = NonNullable<Parameters<ReintersectService["replies"]["update"]>[1]>;
type AsyncCreateOptions = NonNullable<Parameters<ReintersectAsyncClient["replies"]["create"]>[1]>;
type AsyncUpdateOptions = NonNullable<Parameters<ReintersectAsyncClient["replies"]["update"]>[1]>;

const effectCreateOptions: EffectCreateOptions = { strict: true };
const effectUpdateOptions: EffectUpdateOptions = { strict: true };
const asyncCreateOptions: AsyncCreateOptions = {
  signal: new AbortController().signal,
  strict: true,
};
const asyncUpdateOptions: AsyncUpdateOptions = { strict: true };

type AsyncReadOptions = NonNullable<Parameters<ReintersectAsyncClient["replies"]["list"]>[1]>;

const invalidEffectCreateOptions: EffectCreateOptions = {
  // @ts-expect-error Effect document options do not own Promise-facade cancellation.
  signal: new AbortController().signal,
};

// @ts-expect-error Async read options do not accept document rendering options.
const invalidAsyncReadOptions: AsyncReadOptions = { strict: true };

// @ts-expect-error Effect read methods have no second argument.
export type EffectReadOptions = Parameters<ReintersectService["replies"]["list"]>[1];

export const reintersectDocumentCallOptionsTypecheck = {
  asyncCreateOptions,
  asyncUpdateOptions,
  effectCreateOptions,
  effectUpdateOptions,
  invalidAsyncReadOptions,
  invalidEffectCreateOptions,
};
