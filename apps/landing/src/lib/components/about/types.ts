import type { Picture } from "@sveltejs/enhanced-img";

export interface FramedPortrait {
  picture: Picture;
  standin: Picture;
  cropTop: number;
}
