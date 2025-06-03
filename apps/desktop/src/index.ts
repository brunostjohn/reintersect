import { app, BrowserWindow } from "electron";
import { join, resolve } from "node:path";
import started from "electron-squirrel-startup";
import { dirname } from "path";
import { fileURLToPath } from "url";
import { updateElectronApp, UpdateSourceType } from "update-electron-app";
import { UPDATE_BASE_URL } from "./constants";

updateElectronApp({
  updateSource: {
    type: UpdateSourceType.StaticStorage,
    baseUrl: `${UPDATE_BASE_URL}/${process.platform}/${process.arch}`,
  },
});

// eslint-disable-next-line no-underscore-dangle
const __filename = fileURLToPath(import.meta.url);
// eslint-disable-next-line no-underscore-dangle
const __dirname = dirname(__filename);

if (started) {
  app.quit();
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 870,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: join(__dirname, "preload.cjs"),
    },
    ...(process.platform !== "darwin" ? { titleBarOverlay: true } : {}),
    titleBarStyle: "hidden",
    icon: app.isPackaged
      ? join(__dirname, "..", "resources", "Icon.png")
      : join(__dirname, "..", "icons", "NonProdIcon.png"),
  });

  mainWindow.setVibrancy("menu");

  if (!app.isPackaged) {
    mainWindow.loadURL("http://localhost:5173");
    app.dock.setIcon(join(__dirname, "..", "icons", "NonProdIcon.png"));
  }

  if (app.isPackaged) {
    mainWindow.loadFile(resolve(__dirname, "..", "resources", "index.html"));
  }
};

app.whenReady().then(() => {
  createWindow();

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
