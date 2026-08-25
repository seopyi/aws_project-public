import * as path from "node:path";
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from "aws-cdk-lib";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecrAssets from "aws-cdk-lib/aws-ecr-assets";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ecsPatterns from "aws-cdk-lib/aws-ecs-patterns";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import type { Construct } from "constructs";

export interface EatSafeApplicationStackProps extends StackProps {
  environmentName: string;
  bedrockModelId: string;
}

export class EatSafeApplicationStack extends Stack {
  constructor(scope: Construct, id: string, props: EatSafeApplicationStackProps) {
    super(scope, id, props);

    const prefix = `eatsafe-${props.environmentName}`;
    const vpc = new ec2.Vpc(this, "Vpc", {
      vpcName: `${prefix}-vpc`,
      maxAzs: 2,
      natGateways: 0,
      subnetConfiguration: [
        {
          name: "public",
          subnetType: ec2.SubnetType.PUBLIC,
          cidrMask: 24,
        },
        {
          name: "database",
          subnetType: ec2.SubnetType.PRIVATE_ISOLATED,
          cidrMask: 24,
        },
      ],
    });

    const imageBucket = new s3.Bucket(this, "MenuImageBucket", {
      bucketName: undefined,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      lifecycleRules: [{ id: "DeleteTemporaryMenuImages", expiration: Duration.days(1) }],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const deadLetterQueue = new sqs.Queue(this, "DeadLetterQueue", {
      queueName: `${prefix}-analysis-dlq`,
      retentionPeriod: Duration.days(14),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
    });
    const analysisQueue = new sqs.Queue(this, "AnalysisQueue", {
      queueName: `${prefix}-analysis`,
      visibilityTimeout: Duration.minutes(5),
      encryption: sqs.QueueEncryption.SQS_MANAGED,
      deadLetterQueue: { queue: deadLetterQueue, maxReceiveCount: 3 },
    });

    const externalApiKeys = new secretsmanager.Secret(this, "ExternalApiKeys", {
      secretName: `${prefix}/external-api-keys`,
      description: "Server-only public data and Kakao API keys",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          RDA_MENUGEN_API_KEY: "",
          MFDS_API_KEY: "",
          KAKAO_REST_API_KEY: "",
          KAKAO_JAVASCRIPT_KEY: "",
        }),
        generateStringKey: "bootstrap",
        excludePunctuation: true,
      },
    });

    const taskRole = new iam.Role(this, "ApplicationTaskRole", {
      assumedBy: new iam.ServicePrincipal("ecs-tasks.amazonaws.com"),
      description: "Runtime permissions for the EatSafe Next.js task",
    });
    taskRole.addToPolicy(new iam.PolicyStatement({
      sid: "InvokeBedrockAndPolly",
      actions: [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "polly:SynthesizeSpeech",
      ],
      resources: ["*"],
    }));
    imageBucket.grantReadWrite(taskRole);
    analysisQueue.grantSendMessages(taskRole);

    const applicationLogGroup = new logs.LogGroup(this, "ApplicationLogs", {
      logGroupName: `/eatsafe/${props.environmentName}/application`,
      retention: logs.RetentionDays.ONE_MONTH,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const cluster = new ecs.Cluster(this, "Cluster", {
      clusterName: `${prefix}-cluster`,
      vpc,
      containerInsightsV2: ecs.ContainerInsights.ENABLED,
    });
    const databaseSecurityGroup = new ec2.SecurityGroup(this, "DatabaseSecurityGroup", {
      vpc,
      description: "Allow PostgreSQL only from the EatSafe application tasks",
      allowAllOutbound: false,
    });
    const database = new rds.DatabaseInstance(this, "PostgreSql", {
      databaseName: "eatsafe",
      credentials: rds.Credentials.fromGeneratedSecret("eatsafe_admin", {
        secretName: `${prefix}/postgresql`,
      }),
      engine: rds.DatabaseInstanceEngine.postgres({
        version: rds.PostgresEngineVersion.VER_16_13,
      }),
      instanceType: ec2.InstanceType.of(ec2.InstanceClass.BURSTABLE4_GRAVITON, ec2.InstanceSize.MICRO),
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PRIVATE_ISOLATED },
      securityGroups: [databaseSecurityGroup],
      publiclyAccessible: false,
      multiAz: false,
      storageEncrypted: true,
      storageType: rds.StorageType.GP3,
      allocatedStorage: 20,
      maxAllocatedStorage: 100,
      backupRetention: Duration.days(7),
      deletionProtection: false,
      removalPolicy: RemovalPolicy.SNAPSHOT,
    });
    const imageAsset = new ecrAssets.DockerImageAsset(this, "ApplicationImage", {
      directory: path.resolve(__dirname, "../.."),
      platform: ecrAssets.Platform.LINUX_AMD64,
    });

    const service = new ecsPatterns.ApplicationLoadBalancedFargateService(this, "Service", {
      cluster,
      serviceName: `${prefix}-service`,
      cpu: 512,
      memoryLimitMiB: 1024,
      desiredCount: 1,
      minHealthyPercent: 100,
      maxHealthyPercent: 200,
      publicLoadBalancer: true,
      assignPublicIp: true,
      taskSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      circuitBreaker: { rollback: true },
      healthCheckGracePeriod: Duration.seconds(60),
      taskImageOptions: {
        image: ecs.ContainerImage.fromDockerImageAsset(imageAsset),
        containerName: "eatsafe",
        containerPort: 3000,
        taskRole,
        logDriver: ecs.LogDrivers.awsLogs({
          logGroup: applicationLogGroup,
          streamPrefix: "web",
        }),
        environment: {
          NODE_ENV: "production",
          AWS_REGION: this.region,
          BEDROCK_MODEL_ID: props.bedrockModelId,
          SPEECH_MODE: "polly",
          PGHOST: database.dbInstanceEndpointAddress,
          PGPORT: database.dbInstanceEndpointPort,
          PGDATABASE: "eatsafe",
          PGSSLMODE: "require",
          DATABASE_POOL_MAX: "5",
          RUN_DB_SETUP: "true",
          MENU_IMAGE_BUCKET: imageBucket.bucketName,
          ANALYSIS_QUEUE_URL: analysisQueue.queueUrl,
          RDA_MENUGEN_ENDPOINT: "https://apis.data.go.kr/1390803/AgriFood/FdFood1/getKoreanFoodFdFoodList1",
          RDA_MENUGEN_PAGE_SIZE: "20",
          RDA_MENUGEN_TIMEOUT_MS: "20000",
          RDA_MENUGEN_HEALTH_QUERY: "김치찌개",
          ALLERGEN_DATA_MODE: "hybrid",
          WHO_IUIS_MODE: "hybrid",
          WHO_IUIS_CSV_URL: "https://allergen.org/csv.php?table=allergen",
          KAKAO_SEARCH_RADIUS: "5000",
        },
        secrets: {
          PGUSER: ecs.Secret.fromSecretsManager(database.secret!, "username"),
          PGPASSWORD: ecs.Secret.fromSecretsManager(database.secret!, "password"),
          RDA_MENUGEN_API_KEY: ecs.Secret.fromSecretsManager(externalApiKeys, "RDA_MENUGEN_API_KEY"),
          MFDS_API_KEY: ecs.Secret.fromSecretsManager(externalApiKeys, "MFDS_API_KEY"),
          KAKAO_REST_API_KEY: ecs.Secret.fromSecretsManager(externalApiKeys, "KAKAO_REST_API_KEY"),
          KAKAO_JAVASCRIPT_KEY: ecs.Secret.fromSecretsManager(externalApiKeys, "KAKAO_JAVASCRIPT_KEY"),
        },
      },
    });

    for (const applicationSecurityGroup of service.service.connections.securityGroups) {
      databaseSecurityGroup.addIngressRule(applicationSecurityGroup, ec2.Port.tcp(5432), "PostgreSQL from ECS tasks");
    }

    service.targetGroup.configureHealthCheck({
      path: "/api/health",
      healthyHttpCodes: "200",
      interval: Duration.seconds(30),
      timeout: Duration.seconds(5),
    });
    const scaling = service.service.autoScaleTaskCount({ minCapacity: 1, maxCapacity: 3 });
    scaling.scaleOnCpuUtilization("CpuScaling", {
      targetUtilizationPercent: 60,
      scaleInCooldown: Duration.minutes(5),
      scaleOutCooldown: Duration.minutes(1),
    });

    const albOrigin = new origins.LoadBalancerV2Origin(service.loadBalancer, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
      httpPort: 80,
    });
    const distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: `EatSafe Korea ${props.environmentName}`,
      defaultBehavior: {
        origin: albOrigin,
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      },
      additionalBehaviors: {
        "/_next/static/*": {
          origin: albOrigin,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_GET_HEAD_OPTIONS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
          originRequestPolicy: cloudfront.OriginRequestPolicy.CORS_S3_ORIGIN,
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        },
      },
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
    });
    service.taskDefinition.defaultContainer?.addEnvironment(
      "NEXT_PUBLIC_BASE_URL",
      `https://${distribution.distributionDomainName}`,
    );

    const webAcl = new wafv2.CfnWebACL(this, "RegionalWebAcl", {
      name: `${prefix}-alb-waf`,
      scope: "REGIONAL",
      defaultAction: { allow: {} },
      visibilityConfig: {
        cloudWatchMetricsEnabled: true,
        metricName: `${prefix}-waf`,
        sampledRequestsEnabled: true,
      },
      rules: [
        {
          name: "AWSManagedRulesCommonRuleSet",
          priority: 0,
          overrideAction: { none: {} },
          statement: {
            managedRuleGroupStatement: {
              name: "AWSManagedRulesCommonRuleSet",
              vendorName: "AWS",
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${prefix}-common-rules`,
            sampledRequestsEnabled: true,
          },
        },
        {
          name: "RateLimitPerIp",
          priority: 1,
          action: { block: {} },
          statement: {
            rateBasedStatement: {
              aggregateKeyType: "FORWARDED_IP",
              forwardedIpConfig: {
                fallbackBehavior: "MATCH",
                headerName: "X-Forwarded-For",
              },
              limit: 2000,
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${prefix}-rate-limit`,
            sampledRequestsEnabled: true,
          },
        },
      ],
    });
    new wafv2.CfnWebACLAssociation(this, "AlbWebAclAssociation", {
      resourceArn: service.loadBalancer.loadBalancerArn,
      webAclArn: webAcl.attrArn,
    });

    new CfnOutput(this, "WebsiteUrl", {
      value: `https://${distribution.distributionDomainName}`,
      description: "CloudFront URL for the deployed application",
    });
    new CfnOutput(this, "LoadBalancerUrl", { value: `http://${service.loadBalancer.loadBalancerDnsName}` });
    new CfnOutput(this, "MenuImageBucketName", { value: imageBucket.bucketName });
    new CfnOutput(this, "DatabaseEndpoint", { value: database.dbInstanceEndpointAddress });
    new CfnOutput(this, "DatabaseSecretName", { value: database.secret!.secretName });
    new CfnOutput(this, "ExternalApiSecretName", { value: externalApiKeys.secretName });
    new CfnOutput(this, "ClusterName", { value: cluster.clusterName });
    new CfnOutput(this, "ServiceName", { value: service.service.serviceName });
  }
}
