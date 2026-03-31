import type { UnpluginOptions } from "unplugin";
import {
  createComponentNameAnnotateHooks,
  createRollupBundleSizeOptimizationHooks,
  createRollupDebugIdInjectionHooks,
  createRollupDebugIdUploadHooks,
  createRollupModuleMetadataInjectionHooks,
  createRollupReleaseInjectionHooks,
  type Logger,
  type Options,
  type SentrySDKBuildFlags,
  sentryUnpluginFactory,
} from "@sentry/bundler-plugin-core";

function rollupReleaseInjectionPlugin(injectionCode: string): UnpluginOptions {
  return {
    name: "sentry-rollup-release-injection-plugin",
    rollup: createRollupReleaseInjectionHooks(injectionCode),
  };
}

function rollupComponentNameAnnotatePlugin(ignoredComponents?: string[]): UnpluginOptions {
  return {
    name: "sentry-rollup-component-name-annotate-plugin",
    // biome-ignore lint/suspicious/noTsIgnore: some incorrect type bullshit
    // @ts-ignore - some incorrect type bullshit
    rollup: createComponentNameAnnotateHooks(ignoredComponents),
  };
}

function rollupDebugIdInjectionPlugin(): UnpluginOptions {
  return {
    name: "sentry-rollup-debug-id-injection-plugin",
    rollup: createRollupDebugIdInjectionHooks(),
  };
}

function rollupModuleMetadataInjectionPlugin(injectionCode: string): UnpluginOptions {
  return {
    name: "sentry-rollup-module-metadata-injection-plugin",
    rollup: createRollupModuleMetadataInjectionHooks(injectionCode),
  };
}

function rollupDebugIdUploadPlugin(
  upload: (buildArtifacts: string[]) => Promise<void>,
  logger: Logger,
  createDependencyOnBuildArtifacts: () => () => void,
): UnpluginOptions {
  return {
    name: "sentry-rollup-debug-id-upload-plugin",
    rollup: createRollupDebugIdUploadHooks(upload, logger, createDependencyOnBuildArtifacts),
  };
}

function rollupBundleSizeOptimizationsPlugin(
  replacementValues: SentrySDKBuildFlags,
): UnpluginOptions {
  return {
    name: "sentry-rollup-bundle-size-optimizations-plugin",
    // biome-ignore lint/suspicious/noTsIgnore: some incorrect type bullshit
    // @ts-ignore - some incorrect type bullshit
    rollup: createRollupBundleSizeOptimizationHooks(replacementValues),
  };
}

const sentryUnplugin = sentryUnpluginFactory({
  releaseInjectionPlugin: rollupReleaseInjectionPlugin,
  componentNameAnnotatePlugin: rollupComponentNameAnnotatePlugin,
  debugIdInjectionPlugin: rollupDebugIdInjectionPlugin,
  moduleMetadataInjectionPlugin: rollupModuleMetadataInjectionPlugin,
  debugIdUploadPlugin: rollupDebugIdUploadPlugin,
  bundleSizeOptimizationsPlugin: rollupBundleSizeOptimizationsPlugin,
});

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const sentryBunPlugin: (options?: Options) => any = sentryUnplugin.bun;

export type { Options as SentryRollupPluginOptions } from "@sentry/bundler-plugin-core";
export { sentryCliBinaryExists } from "@sentry/bundler-plugin-core";
