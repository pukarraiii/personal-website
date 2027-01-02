// The public surface of the taxonomy module (other modules import only this).
export { TaxonomyRepository } from "./repository.js";
export { taxonomyAdminRouter, taxonomyPublicRouter } from "./routes.js";
export { TaxonomyService } from "./service.js";
