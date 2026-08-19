import "@reintersect/tailwind-config/styles.css";
import type { Preview } from "@storybook/react-native-web-vite";
import { themes } from "storybook/theming";

const preview: Preview = {
  parameters: {
    darkMode: {
      current: "dark",
      darkClass: "dark",
      stylePreview: true,
    },
    docs: {
      theme: themes.dark,
    },
    controls: {
      matchers: {
        color: /(background|color)$/i,
        date: /Date$/i,
      },
    },
  },
};

export default preview;
