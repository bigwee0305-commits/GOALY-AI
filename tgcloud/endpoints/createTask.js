import { endpointDefinitions } from '../lib/endpoints/definitions.js';
import { createEndpointRunner } from '../lib/entrypoint-runtime.js';

// POST /api/createTask — auth faqat ctx.initData.user orqali; logika Phase 3 servislarida.
export default createEndpointRunner(endpointDefinitions.createTask);

