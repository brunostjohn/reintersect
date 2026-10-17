import { logRpcFailure } from "#utils/rpcFailures";
import { approveAppInstall, denyAppInstall } from "./approve";
import { switchDevInstallVersion } from "./devVersion";
import { approveAppDirectInstall, getAppDirectInstallRequest } from "./direct";
import { approveAppReconsent, getAppReconsentRequest } from "./reconsent";
import { getAppInstallRequest } from "./request";
import { AppInstallsRPC } from "./rpc";
import { uninstallApp } from "./uninstall";

const logFailure = logRpcFailure({ scope: "appInstalls", infrastructureTags: ["DbError"] });

export const AppInstallsRPCLive = AppInstallsRPC.toLayer({
  GetAppInstallRequest: (payload) =>
    getAppInstallRequest(payload).pipe(logFailure("getAppInstallRequest")),
  ApproveAppInstall: (payload) => approveAppInstall(payload).pipe(logFailure("approveAppInstall")),
  GetAppDirectInstallRequest: (payload) =>
    getAppDirectInstallRequest(payload).pipe(logFailure("getAppDirectInstallRequest")),
  ApproveAppDirectInstall: (payload) =>
    approveAppDirectInstall(payload).pipe(logFailure("approveAppDirectInstall")),
  DenyAppInstall: (payload) => denyAppInstall(payload).pipe(logFailure("denyAppInstall")),
  GetAppReconsentRequest: ({ installId }) =>
    getAppReconsentRequest(installId).pipe(logFailure("getAppReconsentRequest")),
  ApproveAppReconsent: (payload) =>
    approveAppReconsent(payload).pipe(logFailure("approveAppReconsent")),
  UninstallApp: ({ installId }) => uninstallApp(installId).pipe(logFailure("uninstallApp")),
  SwitchDevInstallVersion: (payload) =>
    switchDevInstallVersion(payload).pipe(logFailure("switchDevInstallVersion")),
});
