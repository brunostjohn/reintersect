import type { Meta, StoryObj } from "@storybook/react-native";
import { Button, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { fn } from "storybook/test";

const meta: Meta<typeof Button> = {
  title: "Example/Button",
  component: Button,
  decorators: [
    (Story) => (
      <View style={{ flex: 1, alignItems: "flex-start" }}>
        <Story />
      </View>
    ),
  ],
  // This component will have an automatically generated Autodocs entry: https://storybook.js.org/docs/writing-docs/autodocs
  tags: ["autodocs"],
  // Use `fn` to spy on the onPress arg, which will appear in the actions panel once invoked: https://storybook.js.org/docs/essentials/actions#story-args
  args: { onPress: fn() },
};

export default meta;

type Story = StoryObj<typeof meta>;

export const Primary: Story = {
  args: {
    size: "default",
    children: () => <Text>Button</Text>,
  },
};

export const Secondary: Story = {
  args: {
    variant: "secondary",
    children: () => <Text>Button</Text>,
  },
};

export const Large: Story = {
  args: {
    size: "lg",
    children: () => <Text>Button</Text>,
  },
};

export const Small: Story = {
  args: {
    size: "sm",
    children: () => <Text>Button</Text>,
  },
};
