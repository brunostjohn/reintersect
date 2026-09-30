export type EmbedFamily = "video" | "audio" | "social";

export interface EmbedPlayerOptions {
  readonly theme: "light" | "dark";
  readonly autoplay: boolean;
}
