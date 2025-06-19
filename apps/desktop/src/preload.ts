import { contextBridge } from "electron";

contextBridge.exposeInMainWorld("RE_IN_DESKTOP_ENV", true);
