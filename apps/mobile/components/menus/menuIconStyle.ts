export const MENU_ICON_TINT = "label";
export const DESTRUCTIVE_MENU_ICON_TINT = "systemRed";
export const MUTED_MENU_ICON_TINT = "systemGray";

export const menuIconStyle = (destructive: boolean) => ({
  renderingMode: "alwaysTemplate" as const,
  tint: destructive ? DESTRUCTIVE_MENU_ICON_TINT : MENU_ICON_TINT,
});

export const mutedMenuIconStyle = {
  renderingMode: "alwaysOriginal" as const,
  tint: MUTED_MENU_ICON_TINT,
};
