import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { registerIpcMain } from "@egoist/tipc/main";
import * as Sentry from "@sentry/electron";
import { app, BrowserWindow } from "electron";
import serve from "electron-serve";
import started from "electron-squirrel-startup";
import { UpdateSourceType, updateElectronApp } from "update-electron-app";
import { auth } from "@/auth";
import { UPDATE_BASE_URL } from "@/constants";
import { router } from "@/tipc";
import { windowRef } from "@/windowRef";

// csp: false — the default injected CSP is `connect-src 'self' <auth origin>`, which blocks
// every other remote the packaged app needs (PostHog via n.reintersect.com, Zero, Meilisearch).
auth.setupMain({ csp: false, scheme: true, bridges: true });

if (app.isPackaged) {
  Sentry.init({
    dsn: "https://aaa8b4791e47b6b64e4b47505ded4af6@o4508829613686784.ingest.de.sentry.io/4509435746517072",
    release: `${import.meta.env.GIT_HASH}`,
    sendDefaultPii: true,
    environment: import.meta.env.APP_ENV === "production" ? "production" : "development",
  });
}

updateElectronApp({
  updateSource: {
    type: UpdateSourceType.StaticStorage,
    baseUrl: `${UPDATE_BASE_URL}/${process.platform}/${process.arch}`,
  },
});

const __filename = fileURLToPath(import.meta.url);

const __dirname = dirname(__filename);

if (started) {
  app.quit();
}

if (process.defaultApp) {
  if (process.argv.length >= 2) {
    app.setAsDefaultProtocolClient("com.reintersect.desktop", process.execPath, [
      resolve(process.argv[1]),
    ]);
  }
} else {
  app.setAsDefaultProtocolClient("com.reintersect.desktop");
}

const gotTheLock = app.requestSingleInstanceLock();
const loadURL = serve({ directory: "resources" });

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (event, commandLine, workingDirectory) => {
    if (windowRef.current) {
      if (windowRef.current.isMinimized()) windowRef.current.restore();
      windowRef.current.focus();
    }
    // const deepLinkUrl = commandLine.pop();
  });

  app.on("open-url", (event, url) => {
    // const deepLinkUrl = url;
  });

  app.whenReady().then(async () => {
    app.setAppUserModelId("com.reintersect.desktop");
    app.setAsDefaultProtocolClient("com.reintersect.desktop");
    app.requestSingleInstanceLock();

    app.on("second-instance", (event, commandLine, workingDirectory) => {
      if (windowRef.current) {
        if (windowRef.current.isMinimized()) windowRef.current.restore();
        windowRef.current.focus();
      }
    });

    createWindow();
    if (app.isPackaged) {
      await loadURL(windowRef.current!);
    }
    registerIpcMain(router);

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}

const createWindow = () => {
  windowRef.current = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      // devTools: !app.isPackaged,
    },
    ...(process.platform !== "darwin" ? { titleBarOverlay: true } : {}),
    titleBarStyle: "hidden",
    icon: app.isPackaged
      ? join(__dirname, "..", "resources", "Icon.png")
      : join(__dirname, "..", "..", "icons", "NonProdIcon.png"),
  });

  windowRef.current.setVibrancy("menu");

  if (!app.isPackaged) {
    windowRef.current.loadURL(process.env.DASHBOARD_URL ?? "http://localhost:5173");
    app.dock?.setIcon(join(__dirname, "..", "..", "icons", "NonProdIcon.png"));
  }

  if (app.isPackaged) {
    windowRef.current.loadFile(resolve(__dirname, "..", "resources", "index.html"));
  }
};
