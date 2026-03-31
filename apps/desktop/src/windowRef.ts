import type { BrowserWindow } from "electron";

export const windowRef = { current: null } as { current: BrowserWindow | null };
