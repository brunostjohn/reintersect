import * as Haptics from "expo-haptics";

export const haptics = {
  error: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
  press: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium),
  select: () => void Haptics.selectionAsync(),
  success: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
  tap: () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
  warning: () => void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning),
};
