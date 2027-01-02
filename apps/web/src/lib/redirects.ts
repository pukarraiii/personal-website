// What the redirect routes return (FR-SEO-04). The API owns the rules.
export interface RedirectRow {
  id: string;
  from: string;
  to: string;
  createdAt: string;
}
