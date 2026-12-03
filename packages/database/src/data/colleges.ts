import { DELHI_COLLEGES } from "./colleges.delhi.js";
import type { SeedCollegeRecord } from "./colleges.types.js";

export type { SeedCollegeRecord } from "./colleges.types.js";

/**
 * Aggregated college seed list organized by state/region.
 * To add colleges from another Indian state, create `colleges.<state>.ts`
 * and spread its exported array here.
 */
export const SEED_COLLEGES: readonly SeedCollegeRecord[] = [...DELHI_COLLEGES];
