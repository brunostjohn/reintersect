import type { Registry } from "@reintersect/backend/rivet";
import { createClient, createRivetKit } from "@reintersect/rivetkit-svelte";
import { API_URL } from "$lib/constants";

export const rivet = createClient<Registry>(`${API_URL}/rivet`);
export const { useActor } = createRivetKit(rivet);
