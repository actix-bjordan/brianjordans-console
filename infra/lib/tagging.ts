// The account's tagging standard (docs/tagging.md). Other CDK repos carry a copy of this file.
import { execSync } from "node:child_process";
import { Aspects, CfnOutput, CfnResource, IAspect, Lazy, Stack, TagManager, Tags } from "aws-cdk-lib";
import { IConstruct } from "constructs";

export type Environment = "Development" | "Test" | "Staging" | "Production";

const ENVIRONMENTS: Environment[] = ["Development", "Test", "Staging", "Production"];

export const OWNER = "brian@metacogni.com";

export interface StandardTags {
  /** App slug; several apps sharing the resources are joined with `+`. */
  finops?: string | readonly string[];
  /** Several environments sharing the resources are joined with `+`, in the standard order. */
  environment?: Environment | readonly Environment[];
  component?: string;
  /** `host/owner/name` */
  repository?: string;
  /** `github-actions/<owner>/<repo>`, `codepipeline/<name>` or `manual:<script>` */
  deployedBy?: string;
  managedBy?: "CDK" | "CloudFormation";
  owner?: string;
}

export const environmentValue = (env: Environment | readonly Environment[]) => {
  const list = [env].flat();
  return ENVIRONMENTS.filter((e) => list.includes(e)).join("+");
};

/** Tags every resource under `scope`; call it on the app for the shared values and on a stack or construct for the rest. */
export function applyStandardTags(scope: IConstruct, t: StandardTags) {
  const tags = Tags.of(scope);
  if (t.finops) tags.add("FinOps", [t.finops].flat().join("+"));
  if (t.environment) tags.add("Environment", environmentValue(t.environment));
  if (t.component) tags.add("Component", t.component);
  if (t.repository) tags.add("Repository", t.repository);
  if (t.deployedBy) tags.add("DeployedBy", t.deployedBy);
  if (t.managedBy || scope.node.scope === undefined) tags.add("ManagedBy", t.managedBy ?? "CDK");
  if (t.owner || scope.node.scope === undefined) tags.add("Owner", t.owner ?? OWNER);
  if (scope.node.scope === undefined) {
    Aspects.of(scope).add(new NameFromPath());
    Aspects.of(scope).add(new TagRawResources());
  }
}

/** Names each taggable resource after its construct path, below any Name set explicitly. */
class NameFromPath implements IAspect {
  visit(node: IConstruct) {
    // Stacks are taggable too, but a stack-level Name would land on every resource without one.
    if (Stack.isStack(node)) return;
    // Most tags live on the CloudFormation resource; a few L2s (dynamodb.TableV2) keep their own and render them into replicas.
    const tags = TagManager.isTaggable(node) ? node.tags : TagManager.isTaggableV2(node) ? node.cdkTagManager : undefined;
    tags?.setTag("Name", node.node.path.replace(/\/(Resource|Default)$/, "").slice(0, 255), 10);
  }
}

const RAW_TAGGED_TYPES = new Set(["AWS::Lambda::Function", "AWS::IAM::Role"]);

/**
 * Gives the stack's tags to resources CDK writes as plain CloudFormation (custom resource handlers and
 * their roles), which Tags.of skips. The tag hook reads only resource-level tags.
 */
class TagRawResources implements IAspect {
  visit(node: IConstruct) {
    if (!CfnResource.isCfnResource(node) || TagManager.isTaggable(node) || !RAW_TAGGED_TYPES.has(node.cfnResourceType)) return;
    // Some handlers (S3 bucket notifications) already render their own tags into the properties.
    if ((node as unknown as { _cfnProperties?: { Tags?: unknown } })._cfnProperties?.Tags !== undefined) return;
    const stack = Stack.of(node);
    const name = node.node.path.replace(/\/(Resource|Default)$/, "").slice(0, 255);
    node.addPropertyOverride(
      "Tags",
      Lazy.any({
        produce: () =>
          Object.entries({ Name: name, ...stack.tags.tagValues() })
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([Key, Value]) => ({ Key, Value })),
      }),
    );
  }
}

const commit = () => {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA;
  try {
    const sha = execSync("git rev-parse HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
    const dirty = execSync("git status --porcelain", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim() !== "";
    return dirty ? `${sha}-dirty` : sha;
  } catch {
    return "unknown";
  }
};

/** Records the deployed commit on the stack; the deployment time is the stack's last update. */
export function recordDeployment(stack: Stack) {
  new CfnOutput(stack, "DeployedCommit", { value: commit(), description: "Git commit of the last deployment" });
}
