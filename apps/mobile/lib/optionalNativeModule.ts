import { requireOptionalNativeModule } from "expo";

export const loadOptionalModule = <T>(nativeModuleName: string, load: () => T): T | null => {
  try {
    if (requireOptionalNativeModule(nativeModuleName) === null) return null;
    return load();
  } catch {
    return null;
  }
};
