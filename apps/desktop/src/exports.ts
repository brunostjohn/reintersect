import type { electronAPI } from "@electron-toolkit/preload";
import type { auth } from "@/auth";
import type { Router } from "@/tipc";

type ElectronAuth = (typeof auth)["$Infer"]["Bridges"];

export type { ElectronAuth, electronAPI, Router };
