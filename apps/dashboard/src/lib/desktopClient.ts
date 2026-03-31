import type { Router } from "@reintersect/desktop";
import { createClient } from "@egoist/tipc/renderer";

export const desktop = createClient<Router>({
  ipcInvoke: window.electron?.ipcRenderer?.invoke,
});
