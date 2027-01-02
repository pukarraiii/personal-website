// Categories and tags as the Dashboard uses them (FR-PRM-02, 03, 08).
export interface TaxonomyRow {
  id: string;
  name: string;
  slug: string;
  /** How many projects use it. */
  projects: number;
}

export interface UsageRow {
  id: string;
  title: string;
  state: string;
}
