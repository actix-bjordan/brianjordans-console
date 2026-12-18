import * as cdk from "aws-cdk-lib";
import type { IConstruct } from "constructs";
import { applyStandardTags as applyTaggingStandard, type StandardTags } from "./tagging.js";

/**
 * Tags applied to every resource in this repository, on top of the account's
 * tagging standard (`tagging.ts`).
 *
 * These double as cost allocation keys, so they have to be activated once in
 * Billing → Cost allocation tags before Cost Explorer will group by them.
 * Keys stay in PascalCase to match the AWS-generated `aws:` namespace, and
 * values stay lowercase and hyphenated so grouping is not split by casing.
 */
export const COMMON_TAGS = {
  /** Everything under the brianjordans.com umbrella, across repositories. */
  Project: "brianjordans",
  /** The workload itself. */
  Application: "management-console",
  CostCenter: "brianjordans-console",
} as const;

/** The standard's values for every stack in this repository; `FinOps` is read by the Metacogni console FinOps page. */
export const STANDARD_TAGS = {
  finops: "brianjordans",
  environment: "Production",
} as const satisfies StandardTags;

/** The cost allocation keys to activate in Billing. */
export const COST_ALLOCATION_TAG_KEYS = [
  "Project",
  "FinOps",
  "Application",
  "Environment",
  "CostCenter",
  "Component",
] as const;

/** Applied once to the app: the repository-wide tags and the standard's `Name`, `Owner` and `ManagedBy`. */
export function applyAppTags(app: cdk.App): void {
  const tags = cdk.Tags.of(app);
  for (const [key, value] of Object.entries(COMMON_TAGS)) {
    tags.add(key, value);
  }
  applyTaggingStandard(app, {
    repository: "github.com/actix-bjordan/brianjordans-console",
    deployedBy: "manual:npx cdk deploy",
  });
}

/**
 * @param component Distinguishes spend within the application, so the load
 * balancer and the compute can be told apart in a cost report. One of the
 * standard's values (`web`, `database`, `storage`, `network`, ...).
 */
export function applyStandardTags(scope: IConstruct, component: string): void {
  applyTaggingStandard(scope, { ...STANDARD_TAGS, component });
}
