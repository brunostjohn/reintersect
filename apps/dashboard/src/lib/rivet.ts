import { createRivetKit, createClient } from "@reintersect/rivetkit-svelte";
import type { Registry } from "@reintersect/backend/rivet";
import { API_URL } from "./constants";

export const rivet = createClient<Registry>(`${API_URL}/rivet`);
export const { useActor } = createRivetKit(rivet);
