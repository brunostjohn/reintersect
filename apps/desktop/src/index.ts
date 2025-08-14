import { app, BrowserWindow } from "electron";
import { join, resolve } from "node:path";
import started from "electron-squirrel-startup";
import { dirname } from "path";
import { fileURLToPath } from "url";
import { updateElectronApp, UpdateSourceType } from "update-electron-app";
// import * as Sentry from "@sentry/electron";
import { UPDATE_BASE_URL } from "./constants";
import { registerIpcMain } from "@egoist/tipc/main";
import { router } from "./tipc";
import serve from "electron-serve";

if (app.isPackaged) {
  // Sentry.init({
  //   dsn: "https://aaa8b4791e47b6b64e4b47505ded4af6@o4508829613686784.ingest.de.sentry.io/4509435746517072",
  // });
}

let mainWindow: BrowserWindow | null = null;

export const openUrl = (url: string) => {
  if (mainWindow) {
    mainWindow.webContents.send("requestNavigate", url);
  }
};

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
    app.setAsDefaultProtocolClient("reintersect", process.execPath, [resolve(process.argv[1])]);
  }
} else {
  app.setAsDefaultProtocolClient("reintersect");
}

const gotTheLock = app.requestSingleInstanceLock();
const loadURL = serve({ directory: "resources" });

if (!gotTheLock) {
  app.quit();
} else {
  app.on("second-instance", (event, commandLine, workingDirectory) => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
    // const deepLinkUrl = commandLine.pop();
  });

  app.on("open-url", (event, url) => {
    // const deepLinkUrl = url;
  });

  app.whenReady().then(async () => {
    createWindow();
    if (app.isPackaged) {
      await loadURL(mainWindow!);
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
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 900,
    minWidth: 1024,
    minHeight: 768,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: "./preload.js",
      devTools: !app.isPackaged,
    },
    ...(process.platform !== "darwin" ? { titleBarOverlay: true } : {}),
    titleBarStyle: "hidden",
    icon: app.isPackaged
      ? join(__dirname, "..", "resources", "Icon.png")
      : join(__dirname, "..", "..", "icons", "NonProdIcon.png"),
  });

  mainWindow.setVibrancy("menu");

  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
    app.dock.setIcon(join(__dirname, "..", "..", "icons", "NonProdIcon.png"));
  }

  if (app.isPackaged) {
    mainWindow.loadFile(resolve(__dirname, "..", "resources", "index.html"));
  }
};
