import type {
  ChatDeleteLifecycle,
  ChatEditLifecycle,
  ChatExtraMenuItems,
  ChatSendLifecycle,
  ChatSurface,
} from "./surface";

const NO_EXTRA_ITEMS: ReturnType<ChatExtraMenuItems> = [];

const noExtraMenuItems: ChatExtraMenuItems = () => NO_EXTRA_ITEMS;

export const useSurfaceWritable = (surface: ChatSurface) => surface.useWritable();

export const useSurfacePermissions = (surface: ChatSurface) => surface.usePermissions();

export const useSurfaceReactions = (surface: ChatSurface) => surface.useReactions();

export const useSurfaceMentions = (surface: ChatSurface) => surface.useMentions();

export const useSurfaceReintersectMention = (surface: ChatSurface) =>
  surface.useReintersectMention();

export const useSurfaceSend = (surface: ChatSurface, lifecycle: ChatSendLifecycle) =>
  surface.useSend(lifecycle);

export const useSurfaceEdit = (surface: ChatSurface, lifecycle: ChatEditLifecycle) =>
  surface.useEdit(lifecycle);

export const useSurfaceDelete = (surface: ChatSurface, lifecycle: ChatDeleteLifecycle) =>
  surface.useDelete(lifecycle);

export const useSurfaceExtraMenuItems = (surface: ChatSurface) =>
  surface.useExtraMenuItems?.(surface) ?? noExtraMenuItems;
