import { view } from "./storybook.requires";
import "@reintersect/ui-react-native/globals.css";

const items = new Map<string, string>();

const storage = {
  getItem: (key: string) => Promise.resolve(items.get(key) ?? null),
  setItem: (key: string, value: string) => {
    items.set(key, value);
    return Promise.resolve();
  },
};

const StorybookUIRoot = view.getStorybookUI({
  storage: {
    getItem: storage.getItem,
    setItem: storage.setItem,
  },
});

export default StorybookUIRoot;
