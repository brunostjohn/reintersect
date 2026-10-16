import type { SdkEffectPackage } from "./types";

declare const __REINTERSECT_SDK_VERSION__: string;

declare const __REINTERSECT_SDK_EFFECT_VERSIONS__: Readonly<Record<SdkEffectPackage, string>>;

declare const __CREATE_REINTERSECT_VERSION__: string;

export const SDK_VERSION = __REINTERSECT_SDK_VERSION__;

export const SDK_EFFECT_VERSIONS = __REINTERSECT_SDK_EFFECT_VERSIONS__;

export const CREATE_REINTERSECT_VERSION = __CREATE_REINTERSECT_VERSION__;
