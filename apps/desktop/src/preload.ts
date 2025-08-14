import { contextBridge, ipcRenderer, type IpcRendererEvent } from "electron";
import { electronAPI } from "@electron-toolkit/preload";

contextBridge.exposeInMainWorld("RE_IN_DESKTOP_ENV", true);
contextBridge.exposeInMainWorld("electron", electronAPI);
contextBridge.exposeInMainWorld("reiDesktop", {
  onRequestNavigate: (callback: (url: string) => void) => {
    const handleEvent = (_: IpcRendererEvent, url: string) => callback(url);
    ipcRenderer.on("requestNavigate", handleEvent);

    return () => ipcRenderer.off("requestNavigate", handleEvent);
  },
});
