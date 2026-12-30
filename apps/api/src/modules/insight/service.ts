import { ROLE_PERMISSIONS, type Permission } from "../../config/policy.js";
import type { ContentService } from "../content/index.js";
import type { Alert, AlertSource } from "./alerts.js";

/** FR-DSH-02, FR-DSH-05: what the Overview shows, limited to what the role may see. */
export class OverviewService {
  constructor(private readonly deps: { content: ContentService; sources: AlertSource[] }) {}

  async get(role: string) {
    const allowed = new Set<Permission>(ROLE_PERMISSIONS[role] ?? []);
    const result: {
      content?: Awaited<ReturnType<ContentService["overview"]>>;
      alerts?: Alert[];
    } = {};
    if (allowed.has("content:manage")) result.content = await this.deps.content.overview();

    const visible = this.deps.sources.filter((source) => allowed.has(source.permission));
    if (visible.length > 0) {
      const collected = await Promise.all(visible.map((source) => source.collect()));
      result.alerts = collected.flat();
    }
    return result;
  }
}
