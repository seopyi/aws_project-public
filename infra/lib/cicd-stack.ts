import { CfnOutput, Duration, Stack, type StackProps } from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import type { Construct } from "constructs";

export interface EatSafeCicdStackProps extends StackProps {
  githubRepository: string;
  githubBranch: string;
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

    const subject = `repo:${props.githubRepository}:ref:refs/heads/${props.githubBranch}`;
    const deployRole = new iam.Role(this, "GitHubDeployRole", {
      roleName: "EatSafeGitHubDeployRole",
      description: `CDK deploy role for ${props.githubRepository} ${props.githubBranch}`,
      maxSessionDuration: Duration.hours(1),
      assumedBy: new iam.WebIdentityPrincipal(provider.openIdConnectProviderArn, {
        StringEquals: {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          "token.actions.githubusercontent.com:sub": subject,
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
    new CfnOutput(this, "GitHubSubject", { value: subject });
  }
}
