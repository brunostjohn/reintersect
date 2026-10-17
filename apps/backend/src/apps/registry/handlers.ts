import { AppWebhookSigner } from "@reintersect/effect/services";
import { Layer } from "effect";
import { logRpcFailure } from "#utils/rpcFailures";
import { archiveApp, createApp, listApps, setAppRedirectUris, updateApp } from "./apps";
import { rotateClientSecret, rotateSigningSecret } from "./credentials";
import { listAppDeliveries, replayDelivery, resumeAppDeliveries } from "./deliveries";
import { addAppDomain, removeAppDomain, verifyAppDomainNow } from "./domains";
import { deleteAppEnvVar, listAppEnvVars, setAppEnvVar } from "./envVars";
import { listAppGithubRepositories, listAppGithubTrustScopes } from "./githubPicker";
import { addAppGithubTrust, removeAppGithubTrust } from "./githubTrust";
import { setAppIcon } from "./icon";
import { rollbackAppVersion } from "./rollback";
import { AppsRPC } from "./rpc";
import { readAppRuntimeLogs } from "./runtimeLogs";
import { appSourceGithubTarget, moveAppSourceToGithub } from "./source";

const logFailure = logRpcFailure({
  scope: "apps",
  infrastructureTags: [
    "DbError",
    "AppSecretStorageError",
    "AppRuntimeLogsUnavailableError",
    "AppRollbackFailedError",
    "AppIconUploadFailedError",
    "AppGithubUnavailableError",
    "AppSourceMoveUnavailableError",
  ],
});

export const AppsRPCLive = AppsRPC.toLayer({
  ListApps: () => listApps.pipe(logFailure("listApps")),
  CreateApp: (payload) => createApp(payload).pipe(logFailure("createApp")),
  UpdateApp: (payload) => updateApp(payload).pipe(logFailure("updateApp")),
  SetAppIcon: (payload) => setAppIcon(payload).pipe(logFailure("setAppIcon")),
  SetAppRedirectUris: (payload) =>
    setAppRedirectUris(payload).pipe(logFailure("setAppRedirectUris")),
  ArchiveApp: ({ appId }) => archiveApp(appId).pipe(logFailure("archiveApp")),
  RotateAppClientSecret: ({ appId }) =>
    rotateClientSecret(appId).pipe(logFailure("rotateAppClientSecret")),
  RotateAppSigningSecret: ({ appId }) =>
    rotateSigningSecret(appId).pipe(logFailure("rotateAppSigningSecret")),
  ListAppEnvVars: ({ appId }) => listAppEnvVars(appId).pipe(logFailure("listAppEnvVars")),
  SetAppEnvVar: (payload) => setAppEnvVar(payload).pipe(logFailure("setAppEnvVar")),
  DeleteAppEnvVar: (payload) => deleteAppEnvVar(payload).pipe(logFailure("deleteAppEnvVar")),
  AddAppDomain: (payload) => addAppDomain(payload).pipe(logFailure("addAppDomain")),
  VerifyAppDomain: (payload) => verifyAppDomainNow(payload).pipe(logFailure("verifyAppDomain")),
  RemoveAppDomain: (payload) => removeAppDomain(payload).pipe(logFailure("removeAppDomain")),
  AddAppGithubTrust: (payload) => addAppGithubTrust(payload).pipe(logFailure("addAppGithubTrust")),
  ListAppGithubRepositories: (payload) =>
    listAppGithubRepositories(payload).pipe(logFailure("listAppGithubRepositories")),
  ListAppGithubTrustScopes: (payload) =>
    listAppGithubTrustScopes(payload).pipe(logFailure("listAppGithubTrustScopes")),
  RemoveAppGithubTrust: (payload) =>
    removeAppGithubTrust(payload).pipe(logFailure("removeAppGithubTrust")),
  GetAppSourceGithubTarget: (payload) =>
    appSourceGithubTarget(payload).pipe(logFailure("getAppSourceGithubTarget")),
  MoveAppSourceToGithub: (payload) =>
    moveAppSourceToGithub(payload).pipe(logFailure("moveAppSourceToGithub")),
  ListAppDeliveries: (payload) => listAppDeliveries(payload).pipe(logFailure("listAppDeliveries")),
  ReplayAppDelivery: (payload) => replayDelivery(payload).pipe(logFailure("replayAppDelivery")),
  ResumeAppDeliveries: ({ appId }) =>
    resumeAppDeliveries(appId).pipe(logFailure("resumeAppDeliveries")),
  ReadAppRuntimeLogs: (payload) =>
    readAppRuntimeLogs(payload).pipe(logFailure("readAppRuntimeLogs")),
  RollbackAppVersion: (payload) =>
    rollbackAppVersion(payload).pipe(logFailure("rollbackAppVersion")),
}).pipe(Layer.provide(AppWebhookSigner.Default));
