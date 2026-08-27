import assert from "node:assert/strict";
import test from "node:test";
import { App } from "aws-cdk-lib";
import { Match, Template } from "aws-cdk-lib/assertions";
import { EatSafeApplicationStack } from "../lib/application-stack";
import { EatSafeCicdStack } from "../lib/cicd-stack";
import { EatSafeMvpStack } from "../lib/mvp-stack";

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

test("운영 알람과 Bedrock Guardrail은 기본으로 만들어진다", () => {
  const app = new App();
  const stack = new EatSafeApplicationStack(app, "TestObservability", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
    alarmEmail: "ops@example.com",
  });
  const template = Template.fromStack(stack);

  template.resourceCountIs("AWS::CloudWatch::Alarm", 10);
  template.resourceCountIs("AWS::CloudWatch::Dashboard", 1);
  template.resourceCountIs("AWS::SNS::Topic", 1);
  template.resourceCountIs("AWS::SNS::Subscription", 1);
  template.hasResourceProperties("AWS::SNS::Subscription", {
    Protocol: "email",
    Endpoint: "ops@example.com",
  });

  // 모든 알람은 알림 대상이 있어야 한다. 알람만 있고 액션이 없으면 아무도 모른다.
  const alarms = template.findResources("AWS::CloudWatch::Alarm");
  for (const [logicalId, alarm] of Object.entries(alarms)) {
    const properties = (alarm as { Properties?: Record<string, unknown> }).Properties ?? {};
    assert.ok(Array.isArray(properties.AlarmActions) && properties.AlarmActions.length > 0, `${logicalId}에 AlarmActions가 없다`);
  }

  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: "eatsafe-test-bedrock-server-errors",
    Namespace: "AWS/Bedrock",
    MetricName: "InvocationServerErrors",
  });
  template.hasResourceProperties("AWS::CloudWatch::Alarm", {
    AlarmName: "eatsafe-test-rds-free-storage-low",
    ComparisonOperator: "LessThanThreshold",
  });

  template.resourceCountIs("AWS::Bedrock::Guardrail", 1);
  template.resourceCountIs("AWS::Bedrock::GuardrailVersion", 1);
  template.hasResourceProperties("AWS::Bedrock::Guardrail", {
    // 입력에서 BLOCK하면 메뉴판 사진에서 온 정상 입력까지 502가 된다. 차단은 출력에서만 한다.
    TopicPolicyConfig: Match.objectLike({
      TopicsConfig: Match.arrayWith([
        Match.objectLike({ Name: "AllergySafetyVerdict", Type: "DENY", InputAction: "NONE", OutputAction: "BLOCK" }),
        Match.objectLike({ Name: "MedicalAdvice", Type: "DENY", InputAction: "NONE", OutputAction: "BLOCK" }),
      ]),
    }),
  });
  // 매장 전화번호·주소는 메뉴판에서 의도적으로 추출하는 값이라 PII 마스킹을 켜면 안 된다.
  template.hasResource("AWS::Bedrock::Guardrail", {
    Properties: Match.objectLike({ SensitiveInformationPolicyConfig: Match.absent() }),
  });

  // 태스크가 Guardrail을 적용할 수 있어야 의미가 있다.
  const rendered = JSON.stringify(template.toJSON());
  assert.match(rendered, /bedrock:ApplyGuardrail/);
  template.hasResourceProperties("AWS::ECS::TaskDefinition", {
    ContainerDefinitions: Match.arrayWith([Match.objectLike({
      Environment: Match.arrayWith([
        Match.objectLike({ Name: "BEDROCK_GUARDRAIL_ID" }),
        Match.objectLike({ Name: "BEDROCK_GUARDRAIL_VERSION" }),
      ]),
    })]),
  });
});

test("오리진 락은 값을 줬을 때만 켜지고 WAF가 헤더 없는 요청을 차단한다", () => {
  const withoutLock = Template.fromStack(new EatSafeApplicationStack(new App(), "TestNoLock", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
  }));
  assert.doesNotMatch(JSON.stringify(withoutLock.toJSON()), /x-origin-verify/);
  withoutLock.hasOutput("OriginLockEnabled", { Value: "false" });

  const withLock = Template.fromStack(new EatSafeApplicationStack(new App(), "TestWithLock", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
    originVerifySecret: "origin-secret-value",
  }));
  withLock.hasOutput("OriginLockEnabled", { Value: "true" });
  withLock.hasResourceProperties("AWS::CloudFront::Distribution", {
    DistributionConfig: Match.objectLike({
      Origins: Match.arrayWith([Match.objectLike({
        OriginCustomHeaders: Match.arrayWith([
          Match.objectLike({ HeaderName: "x-origin-verify", HeaderValue: "origin-secret-value" }),
        ]),
      })]),
    }),
  });
  // 차단 규칙은 관리형 룰보다 먼저 평가되어야 한다.
  withLock.hasResourceProperties("AWS::WAFv2::WebACL", {
    Rules: Match.arrayWith([
      Match.objectLike({
        Name: "BlockDirectAlbAccess",
        Priority: 0,
        Action: { Block: {} },
        Statement: Match.objectLike({
          NotStatement: Match.objectLike({
            Statement: Match.objectLike({
              ByteMatchStatement: Match.objectLike({
                SearchString: "origin-secret-value",
                PositionalConstraint: "EXACTLY",
              }),
            }),
          }),
        }),
      }),
      Match.objectLike({ Name: "AWSManagedRulesCommonRuleSet", Priority: 1 }),
      Match.objectLike({ Name: "RateLimitPerIp", Priority: 2 }),
    ]),
  });
});

test("CI/CD 스택은 특정 GitHub 저장소의 브랜치·환경 subject만 신뢰한다", () => {
  const app = new App();
  const stack = new EatSafeCicdStack(app, "TestCicd", {
    env,
    githubRepository: "seopyi/aws_project",
    githubBranch: "main",
    githubEnvironment: "demo",
  });
  const template = Template.fromStack(stack);

  template.resourceCountIs("Custom::AWSCDKOpenIdConnectProvider", 1);
  template.hasResourceProperties("AWS::IAM::Role", {
    RoleName: "EatSafeGitHubDeployRole",
  });
  const rendered = JSON.stringify(template.toJSON());
  assert.match(rendered, /repo:seopyi\/aws_project:ref:refs\/heads\/main/);
  assert.match(rendered, /repo:seopyi\/aws_project:environment:demo/);
  assert.match(rendered, /repo:seopyi@\*\/aws_project@\*:environment:demo/);
  assert.match(rendered, /token\.actions\.githubusercontent\.com:aud/);
  assert.match(rendered, /cdk-hnb659fds-/);
  assert.match(rendered, /secretsmanager:GetSecretValue/);
  assert.match(rendered, /secret:ExternalApiKeys\*/);
});

test("저비용 MVP 스택은 단일 EC2와 로컬 PostgreSQL만 상시 실행한다", () => {
  const mvpOriginSecret = "test-origin-secret-1234567890-abcdef";
  const app = new App();
  const stack = new EatSafeMvpStack(app, "TestMvp", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
    originVerifySecret: mvpOriginSecret,
  });
  const template = Template.fromStack(stack);

  template.resourceCountIs("AWS::EC2::Instance", 1);
  template.resourceCountIs("AWS::EC2::EIP", 1);
  template.resourceCountIs("AWS::CloudFront::Distribution", 1);
  template.resourceCountIs("AWS::S3::Bucket", 1);
  template.resourceCountIs("AWS::SecretsManager::Secret", 2);
  template.resourceCountIs("AWS::SSM::Association", 2);
  template.resourceCountIs("AWS::CloudWatch::Alarm", 2);
  template.resourceCountIs("AWS::ECS::Service", 0);
  template.resourceCountIs("AWS::ElasticLoadBalancingV2::LoadBalancer", 0);
  template.resourceCountIs("AWS::RDS::DBInstance", 0);
  template.resourceCountIs("AWS::WAFv2::WebACL", 0);
  template.resourceCountIs("AWS::EC2::NatGateway", 0);
  template.resourceCountIs("AWS::SQS::Queue", 0);

  template.hasResourceProperties("AWS::S3::Bucket", {
    LifecycleConfiguration: {
      Rules: Match.arrayWith([
        Match.objectLike({ Id: "ExpireDatabaseBackups", ExpirationInDays: 14 }),
        Match.objectLike({ Id: "ExpireSsmDeploymentLogs", ExpirationInDays: 30 }),
      ]),
    },
  });

  template.hasResourceProperties("AWS::EC2::Instance", {
    InstanceType: "t3.small",
    MetadataOptions: Match.objectLike({
      HttpTokens: "required",
      HttpPutResponseHopLimit: 2,
    }),
    BlockDeviceMappings: Match.arrayWith([Match.objectLike({
      DeviceName: "/dev/xvda",
      Ebs: Match.objectLike({
        Encrypted: true,
        VolumeSize: 30,
        VolumeType: "gp3",
      }),
    })]),
  });

  // SSH와 PostgreSQL은 외부에 열지 않고 CloudFront 오리진 HTTP만 받는다.
  const rendered = JSON.stringify(template.toJSON());
  assert.doesNotMatch(rendered, /FromPort":22/);
  assert.doesNotMatch(rendered, /FromPort":5432/);
  assert.match(rendered, new RegExp(mvpOriginSecret));
  assert.match(rendered, /AmazonSSMManagedInstanceCore/);
  assert.match(rendered, /bedrock:InvokeModel/);
  assert.match(rendered, /polly:SynthesizeSpeech/);
  assert.match(rendered, /AWS-RunPatchBaseline/);
});

test("EC2 MVP는 오리진 검증 비밀값 없이 합성되지 않는다", () => {
  assert.throws(() => new EatSafeMvpStack(new App(), "TestMvpNoLock", {
    env,
    environmentName: "test",
    bedrockModelId: "global.amazon.nova-2-lite-v1:0",
    originVerifySecret: "",
  }), /오리진 검증 값/);
});
