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

    // 잡이 `environment:`를 선언하면 GitHub은 sub 클레임을 브랜치가 아니라 환경 이름으로 발급한다.
    // 배포 잡과 그 밖의 잡이 같은 역할을 쓰므로 두 형태를 모두 신뢰한다.
    const subjects = [`repo:${props.githubRepository}:ref:refs/heads/${props.githubBranch}`];
    if (props.githubEnvironment) {
      subjects.push(`repo:${props.githubRepository}:environment:${props.githubEnvironment}`);
    }
    const deployRole = new iam.Role(this, "GitHubDeployRole", {
      roleName: "EatSafeGitHubDeployRole",
      description: `CDK deploy role for ${props.githubRepository} ${props.githubBranch}`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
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
