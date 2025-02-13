import { app, BrowserWindow } from "electron";
import path from "node:path";
import started from "electron-squirrel-startup";

// eslint-disable-next-line no-underscore-dangle
const __dirname = import.meta.dirname;

if (started) {
  app.quit();
}

const createWindow = () => {
  const mainWindow = new BrowserWindow({
    width: 1200,
    height: 870,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
    },
    trafficLightPosition: { x: 15, y: 20 },
    ...(process.platform !== "darwin" ? { titleBarOverlay: true } : {}),
    titleBarStyle: "hidden",
  });

  mainWindow.setVibrancy("sidebar");
  mainWindow.loadURL("http://localhost:5173");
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
