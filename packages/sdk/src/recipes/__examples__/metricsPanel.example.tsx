import { createReintersectApp } from "@reintersect/sdk/app";
import { metricsPanel } from "@reintersect/sdk/recipes";

export const Revenue = metricsPanel({ type: "revenue", title: "Revenue" });

export const app = createReintersectApp({ name: "Metrics" }).addBlock(Revenue);

export const revenuePanel = Revenue.insert(
  { title: "Revenue", dashboardUrl: "https://bi.example.com/revenue" },
  {
    state: {
      updatedAt: "2026-10-05T09:00:00Z",
      ranges: [
        {
          label: "7 days",
          metrics: [
            {
              label: "Revenue",
              value: 12_400,
              format: "currency",
              currency: "EUR",
              delta: { value: 0.08, percent: true, goodWhen: "up" },
            },
            { label: "Orders", value: 312, trend: [40, 42, 51, 38, 44, 47, 50] },
          ],
          chart: {
            kind: "bar",
            title: "Orders per day",
            series: [
              {
                name: "Orders",
                points: [
                  { label: "Mon", value: 40 },
                  { label: "Tue", value: 42 },
                ],
              },
            ],
          },
        },
      ],
    },
  },
);
