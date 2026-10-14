import { setCircleCardExtras } from "@reintersect/tiptap-svelte";
import CircleMentionCard from "./CircleMentionCard.svelte";

export const provideCircleCardExtras = () => setCircleCardExtras({ card: CircleMentionCard });
