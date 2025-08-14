import { createClient } from "@egoist/tipc/renderer";
import type { Router } from "../../../desktop/src/tipc";

export const desktop = createClient<Router>({
  ipcInvoke: window.electron?.ipcRenderer?.invoke,
});
