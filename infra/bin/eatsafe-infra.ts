#!/usr/bin/env node
import "source-map-support/register";
import { App, Tags } from "aws-cdk-lib";
import { EatSafeApplicationStack } from "../lib/application-stack";
import { EatSafeCicdStack } from "../lib/cicd-stack";

const app = new App();
const account = process.env.CDK_DEFAULT_ACCOUNT ?? app.node.tryGetContext("account");
const region = app.node.tryGetContext("region") ?? process.env.CDK_DEFAULT_REGION ?? "ap-northeast-2";
if (!account) throw new Error("AWS account가 필요합니다. aws login 후 실행하거나 -c account=123456789012를 지정하세요.");
if (region !== "ap-northeast-2") {
  throw new Error("현재 인프라는 서울 리전(ap-northeast-2)의 2개 AZ를 기준으로 검증되었습니다.");
}

// Stack.availabilityZones를 사용하는 L2 construct가 synth 중 계정 조회를 하지 않도록
// 발표 대상 서울 리전의 두 AZ를 명시한다. 물리 AZ 매핑은 계정별로 AWS가 처리한다.
app.node.setContext(
  `availability-zones:account=${account}:region=${region}`,
  ["ap-northeast-2a", "ap-northeast-2c"],
);

const environmentName = app.node.tryGetContext("environment") ?? "demo";
const githubRepository = app.node.tryGetContext("githubRepository") ?? "seopyi/aws_project";
const githubBranch = app.node.tryGetContext("githubBranch") ?? "main";
const githubOidcProviderArn = app.node.tryGetContext("githubOidcProviderArn");
const bedrockModelId = app.node.tryGetContext("bedrockModelId") ?? "global.amazon.nova-2-lite-v1:0";

const env = { account, region };
const commonTags: Record<string, string> = {
  Project: "EatSafeKorea",
  Environment: environmentName,
  ManagedBy: "AWS-CDK",
};

const application = new EatSafeApplicationStack(app, "EatSafeApplicationStack", {
  env,
  environmentName,
  bedrockModelId,
  description: "EatSafe Korea Docker application and managed AWS runtime",
});

const cicd = new EatSafeCicdStack(app, "EatSafeCicdStack", {
  env,
  githubRepository,
  githubBranch,
  githubOidcProviderArn,
  description: "GitHub Actions OIDC role for EatSafe Korea CDK deployments",
});

for (const [key, value] of Object.entries(commonTags)) {
  Tags.of(application).add(key, value);
  Tags.of(cicd).add(key, value);
}
