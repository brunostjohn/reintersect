import { join, resolve } from "node:path";
import { dirname } from "path";
import { fileURLToPath } from "url";
import { registerIpcMain } from "@egoist/tipc/main";
import { app, BrowserWindow, session } from "electron";
import serve from "electron-serve";
import started from "electron-squirrel-startup";
import Store from "electron-store";
import { Cookie } from "tough-cookie";
import { UpdateSourceType, updateElectronApp } from "update-electron-app";
import { auth } from "@/auth";
// import * as Sentry from "@sentry/electron";
import { UPDATE_BASE_URL } from "./constants";
import { router } from "./tipc";

const store = new Store();

const CACHE_COOKIES = [
  "AWSALB",
  "AWSALBCORS",
  "_Secure-better-auth.session_token",
  "__Secure-better-auth.session_data",
];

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
    session.defaultSession.webRequest.onHeadersReceived(
      {
        urls: ["https://api.reintersect.com/*"],
      },
      async (details, cb) => {
        if (
          !(
            details.responseHeaders &&
            details.responseHeaders["set-cookie"] &&
            details.responseHeaders["set-cookie"].length
          )
        ) {
          cb({ cancel: false, responseHeaders: details.responseHeaders });
          return;
        }

        const parsedCookies = details.responseHeaders["set-cookie"]
          .map((cookie) => Cookie.parse(cookie))
          .filter(Boolean) as Cookie[];

        const cacheCookies = parsedCookies.filter((cookie) => CACHE_COOKIES.includes(cookie.key));

        for (const cookie of cacheCookies) {
          store.set(cookie.key, cookie.value ?? "");
        }

        cb({ cancel: false, responseHeaders: details.responseHeaders });
      },
    );

    session.defaultSession.webRequest.onBeforeSendHeaders(
      {
        urls: ["https://api.reintersect.com/*"],
      },
      (details, cb) => {
        let serialisedCookies = "";
        for (const cookie of CACHE_COOKIES) {
          const cookieValue = store.get(cookie) as string;
          if (cookieValue) {
            serialisedCookies += `${cookie}=${encodeURIComponent(cookieValue)}; `;
          }
        }

        details.requestHeaders["Cookie"] = serialisedCookies;
        details.requestHeaders["Origin"] = "https://api.reintersect.com";

        cb({ cancel: false, requestHeaders: details.requestHeaders });
      },
    );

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

  mainWindow.setVibrancy("menu");

  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
    app.dock.setIcon(join(__dirname, "..", "..", "icons", "NonProdIcon.png"));
  }

  if (app.isPackaged) {
    mainWindow.loadFile(resolve(__dirname, "..", "resources", "index.html"));
  }

  auth.setupMain({
    window: () => mainWindow,
    resolve: resolve,
  });
};
