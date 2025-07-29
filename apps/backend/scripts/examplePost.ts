export const examplePost = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        {
          text: "I’ve been researching alternatives to our current job queue + cron infra.",
          type: "text",
        },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          text: "Temporal looks super promising — guarantees state + retries, and handles complex workflows better than our current retry spaghetti.",
          type: "text",
        },
      ],
    },
    { type: "paragraph" },
    { type: "paragraph", content: [{ text: "Use cases we’d benefit from:", type: "text" }] },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ text: "Automated onboarding sequences", type: "text" }],
            },
          ],
        },
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ text: "Retry-heavy data syncs", type: "text" }] },
          ],
        },
        {
          type: "listItem",
          content: [
            { type: "paragraph", content: [{ text: "Audit logging for job state", type: "text" }] },
          ],
        },
      ],
    },
    { type: "paragraph" },
    {
      type: "paragraph",
      content: [
        {
          text: "Curious what folks think. We could try this out in a non-critical workflow.",
          type: "text",
        },
        { type: "hardBreak" },
        { type: "hardBreak" },
        { text: "Article that sparked this if you want to read up: ", type: "text" },
        { type: "emoji", attrs: { name: "link" } },
        { text: " ", type: "text" },
        {
          text: "Temporal vs BullMQ",
          type: "text",
          marks: [
            {
              type: "link",
              attrs: { href: "https://www.intercom.com/", class: "link", target: "_blank" },
            },
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "paragraph",
          content: [
            { text: "The article argues that ", type: "text" },
            {
              text: "Temporal is better suited for complex, stateful workflows",
              type: "text",
              marks: [{ type: "bold" }],
            },
            { text: " like retries, chaining, and visibility, while ", type: "text" },
            {
              text: "BullMQ works for simple, stateless job queues",
              type: "text",
              marks: [{ type: "bold" }],
            },
            {
              text: ". For our customer data syncs, Temporal offers more reliability and observability at the cost of setup overhead.",
              type: "text",
            },
          ],
        },
      ],
    },
  ],
};

export const examplePost2 = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { text: "Hey team!", type: "text" },
        { type: "hardBreak" },
        { type: "hardBreak" },
        { type: "emoji", attrs: { name: "mega" } },
        { text: " Heads up — we’ve had ", type: "text" },
        { text: "4 support tickets this week", type: "text", marks: [{ type: "bold" }] },
        { text: " about CSV export failing with a vague ", type: "text" },
        { text: "500", type: "text", marks: [{ type: "code" }] },
        { text: " error.", type: "text" },
      ],
    },
    {
      type: "paragraph",
      content: [
        {
          text: "All reports came from the dashboard’s “Export to CSV” feature in the analytics module.",
          type: "text",
        },
      ],
    },
    {
      type: "bulletList",
      content: [
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [
                { text: 'Seems to happen when the filter is set to "Last 30 Days"', type: "text" },
              ],
            },
          ],
        },
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ text: "Fails on both Chrome and Safari", type: "text" }],
            },
          ],
        },
        {
          type: "listItem",
          content: [
            {
              type: "paragraph",
              content: [{ text: "Intercom thread w/ logs and repro steps here: ", type: "text" }],
            },
          ],
        },
      ],
    },
    { type: "paragraph" },
    {
      type: "paragraph",
      content: [
        { type: "emoji", attrs: { name: "link" } },
        { text: " ", type: "text" },
        {
          text: "Intercom",
          type: "text",
          marks: [
            {
              type: "link",
              attrs: { href: "https://www.intercom.com/", class: "link", target: "_blank" },
            },
          ],
        },
      ],
    },
    {
      type: "blockquote",
      content: [
        {
          type: "orderedList",
          attrs: { start: 1 },
          content: [
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      text: "Erik from FinchBank",
                      type: "text",
                      marks: [{ type: "bold" }, { type: "italic" }],
                    },
                  ],
                },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Tried exporting “Last 30 days” analytics",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: 'Got red toast: "Something went wrong. Please try again."',
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Browser: Chrome 125 (MacOS)",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      text: "Ava from GreenFlow",
                      type: "text",
                      marks: [{ type: "bold" }, { type: "italic" }],
                    },
                  ],
                },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: 'Same failure when using "Last 30 Days"',
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Said it used to work last week",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Using Safari 17.1",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      text: "Sanjay from MetricNest",
                      type: "text",
                      marks: [{ type: "bold" }, { type: "italic" }],
                    },
                  ],
                },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Reported issue in Zoom call w/ CS rep",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Tried multiple browsers; only fails on specific filter",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Confirms date range was set to “Last 30 Days”",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
            {
              type: "listItem",
              content: [
                {
                  type: "paragraph",
                  content: [
                    {
                      text: "Nora from TeamUp",
                      type: "text",
                      marks: [{ type: "bold" }, { type: "italic" }],
                    },
                  ],
                },
                {
                  type: "bulletList",
                  content: [
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Attachments: Screenshot of error + HAR file",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                    {
                      type: "listItem",
                      content: [
                        {
                          type: "paragraph",
                          content: [
                            {
                              text: "Timestamp of issue: Jul 14 @ 10:42am UTC",
                              type: "text",
                              marks: [{ type: "italic" }],
                            },
                          ],
                        },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    { type: "paragraph" },
    {
      type: "paragraph",
      content: [
        {
          text: "Can someone from the backend take a first look pls ? I’ll try to repro locally too.",
          type: "text",
        },
      ],
    },
  ],
};
