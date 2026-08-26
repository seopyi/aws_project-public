import { CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";

export interface EatSafeCicdStackProps extends StackProps {
  githubRepository: string;
  githubBranch: string;
  githubEnvironment?: string;
  githubOidcProviderArn?: string;
}

export class EatSafeCicdStack extends Stack {
  constructor(scope: Construct, id: string, props: EatSafeCicdStackProps) {
    super(scope, id, props);

    const provider = props.githubOidcProviderArn
      ? iam.OpenIdConnectProvider.fromOpenIdConnectProviderArn(this, "GitHubProvider", props.githubOidcProviderArn)
      : new iam.OpenIdConnectProvider(this, "GitHubProvider", {
          url: "https://token.actions.githubusercontent.com",
          clientIds: ["sts.amazonaws.com"],
        });

    // sub 클레임은 두 축으로 달라진다.
    // 1) 잡이 `environment:`를 선언하면 브랜치 대신 환경 이름이 담긴다.
    // 2) 조직이 불변 ID 포함 설정을 켜면 소유자·저장소 이름 뒤에 숫자 ID가 붙는다
    //    (`repo:org@320928149/repo@1346894276:...`). 이름에는 @가 올 수 없으므로
    //    `@*`는 해당 조직·저장소의 ID 형태만 매칭한다.
    const [owner, repository] = props.githubRepository.split("/");
    const repositoryForms = [`${owner}/${repository}`, `${owner}@*/${repository}@*`];
    const claims = [`ref:refs/heads/${props.githubBranch}`];
    if (props.githubEnvironment) {
      claims.push(`environment:${props.githubEnvironment}`);
    }
    const subjects = repositoryForms.flatMap((form) => claims.map((claim) => `repo:${form}:${claim}`));
    const deployRole = new iam.Role(this, "GitHubDeployRole", {
      roleName: "EatSafeGitHubDeployRole",
      description: `CDK deploy role for ${props.githubRepository} ${props.githubBranch}`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
        },
        StringLike: {
          "token.actions.githubusercontent.com:sub": subjects,
        },
      }),
    });

    deployRole.addToPolicy(new iam.PolicyStatement({
      sid: "AssumeCdkBootstrapRoles",
      actions: ["sts:AssumeRole"],
      resources: [`arn:${this.partition}:iam::${this.account}:role/cdk-hnb659fds-*`],
    }));
    deployRole.addToPolicy(new iam.PolicyStatement({
      sid: "ReadCdkBootstrapMetadata",
      actions: ["ssm:GetParameter", "cloudformation:DescribeStacks", "ecr:GetAuthorizationToken"],
      resources: ["*"],
    }));
    deployRole.addToPolicy(new iam.PolicyStatement({
      sid: "ReadDeploymentSecret",
      actions: ["secretsmanager:GetSecretValue"],
      resources: [
        `arn:${this.partition}:secretsmanager:${this.region}:${this.account}:secret:ExternalApiKeys*`,
      ],
    }));

    new CfnOutput(this, "GitHubDeployRoleArn", {
      value: deployRole.roleArn,
      description: "Set this value as the GitHub Actions repository variable AWS_ROLE_ARN",
    });
    new CfnOutput(this, "GitHubSubject", { value: subjects.join(", ") });
  }
}
