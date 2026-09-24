const WEBP_AVATAR_RUNG = /__v\/w128\.webp$/;

export const desktopAvatarUrl = (url: string) => url.replace(WEBP_AVATAR_RUNG, "__v/w128.jpeg");
