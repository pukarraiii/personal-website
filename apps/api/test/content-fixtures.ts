// A service that is complete enough to publish (FR-CNT-10). Tests start from this and change what
// they are about.
export const doc = (text: string) => ({
  type: "doc",
  content: [{ type: "paragraph", content: [{ type: "text", text }] }],
});

export const PAGE_FIELDS = { body: doc("A page.") };

export const SERVICE_FIELDS = {
  shortDescription: "A short description",
  description: doc("The full description."),
};
