import assert from "node:assert/strict";
import test from "node:test";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { EatSafeApplicationStack } from "../lib/application-stack";
import { EatSafeCicdStack } from "../lib/cicd-stack";

const env = { account: "111111111111", region: "ap-northeast-2" };

test("애플리케이션 스택은 현재 Docker 앱과 관리형 AWS 런타임을 함께 만든다", () => {
  const app = new App();
  const stack = new EatSafeApplicationStack(app, "TestApplication", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
  });
  const template = Template.fromStack(stack);

  template.resourceCountIs("AWS::ECS::Service", 1);
  template.resourceCountIs("AWS::ElasticLoadBalancingV2::LoadBalancer", 1);
  template.resourceCountIs("AWS::CloudFront::Distribution", 1);
  template.resourceCountIs("AWS::WAFv2::WebACL", 1);
  template.resourceCountIs("AWS::S3::Bucket", 1);
  template.resourceCountIs("AWS::RDS::DBInstance", 1);
  template.resourceCountIs("AWS::RDS::DBSubnetGroup", 1);
  template.resourceCountIs("AWS::DynamoDB::Table", 0);
  template.resourceCountIs("AWS::EFS::FileSystem", 0);
  template.resourceCountIs("AWS::SecretsManager::Secret", 2);
  template.resourceCountIs("AWS::SQS::Queue", 2);
  template.hasResourceProperties("AWS::ECS::TaskDefinition", {
    ContainerDefinitions: Match.arrayWith([Match.objectLike({
      Name: "eatsafe",
      PortMappings: Match.arrayWith([Match.objectLike({ ContainerPort: 3000 })]),
      Environment: Match.arrayWith([
        Match.objectLike({ Name: "PGHOST" }),
        Match.objectLike({ Name: "PGDATABASE", Value: "eatsafe" }),
        Match.objectLike({ Name: "RUN_DB_SETUP", Value: "true" }),
      ]),
      Secrets: Match.arrayWith([
        Match.objectLike({ Name: "PGUSER" }),
        Match.objectLike({ Name: "PGPASSWORD" }),
      ]),
    })]),
  });
  template.hasResourceProperties("AWS::ECS::Service", {
    DeploymentConfiguration: Match.objectLike({
      MaximumPercent: 200,
      MinimumHealthyPercent: 100,
    }),
  });
  template.hasResourceProperties("AWS::RDS::DBInstance", {
    DBName: "eatsafe",
    Engine: "postgres",
    EngineVersion: "16.13",
    StorageEncrypted: true,
    PubliclyAccessible: false,
    BackupRetentionPeriod: 7,
  });
  template.hasResourceProperties("AWS::WAFv2::WebACL", {
    Rules: Match.arrayWith([Match.objectLike({
      Name: "RateLimitPerIp",
      Statement: Match.objectLike({
        RateBasedStatement: Match.objectLike({
          AggregateKeyType: "FORWARDED_IP",
          Limit: 2000,
        }),
      }),
    })]),
  });
});

test("CI/CD 스택은 특정 GitHub 저장소 main 브랜치만 신뢰한다", () => {
  const app = new App();
  const stack = new EatSafeCicdStack(app, "TestCicd", {
    env,
    githubRepository: "seopyi/aws_project",
    githubBranch: "main",
  });
  const template = Template.fromStack(stack);

  template.resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 1);
  template.hasResourceProperties("AWS::IAM::Role", {
    RoleName: "EatSafeGitHubDeployRole",
  });
  const rendered = JSON.stringify(template.toJSON());
  assert.match(rendered, /repo:seopyi\/aws_project:ref:refs\/heads\/main/);
  assert.match(rendered, /token\.actions\.githubusercontent\.com:aud/);
  assert.match(rendered, /cdk-hnb659fds-/);
});
