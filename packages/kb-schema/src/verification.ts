import { z } from "zod";

/**
 * How far a volatile fact (a price, tax, law, rule or dated event) can be trusted.
 * - verified: checked against a cited source by a person
 * - auto: taken by the pipeline from a cited open source, not yet human-checked
 * - knowledge: general knowledge, no source checked
 * - estimate: a computed or rough figure, labelled as such
 */
export const Verification = z.enum(["verified", "auto", "knowledge", "estimate"]);
export type Verification = z.infer<typeof Verification>;
