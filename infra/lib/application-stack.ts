import { createHash } from "node:crypto";
import * as path from "node:path";
import {
  CfnOutput,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from "aws-cdk-lib";
import * as bedrock from "aws-cdk-lib/aws-bedrock";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as ec2 from "aws-cdk-lib/aws-ec2";
import * as ecrAssets from "aws-cdk-lib/aws-ecr-assets";
import * as ecs from "aws-cdk-lib/aws-ecs";
import * as ecsPatterns from "aws-cdk-lib/aws-ecs-patterns";
import * as elbv2 from "aws-cdk-lib/aws-elasticloadbalancingv2";
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as rds from "aws-cdk-lib/aws-rds";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import type { Construct } from "constructs";

export interface EatSafeApplicationStackProps extends StackProps {
  environmentName: string;
  bedrockModelId: string;
  /** 값이 있으면 CloudFront가 이 헤더를 붙이고 WAF가 없는 요청을 차단해 ALB 직접 접근을 막는다. */
  originVerifySecret?: string;
  /** 값이 있으면 알람 SNS 주제를 이 주소로 구독한다. 구독 확인 메일을 눌러야 활성화된다. */
  alarmEmail?: string;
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
      description: "Server-only public data, Kakao, and CLOVA OCR API keys",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          RDA_MENUGEN_API_KEY: "",
          MFDS_API_KEY: "",
          KAKAO_REST_API_KEY: "",
          KAKAO_JAVASCRIPT_KEY: "",
          // 비어 있으면 앱이 Bedrock 단독 인식으로 강등된다. lib/scan.ts의 OCR 근거 검증을
          // 쓰려면 배포 후 두 값을 채워야 한다.
          CLOVA_OCR_INVOKE_URL: "",
          CLOVA_OCR_SECRET: "",
        }),
        generateStringKey: "bootstrap",
        excludePunctuation: true,
      },
    });

    // 안전 판정은 lib/judge.ts 규칙 엔진이 하고 Bedrock은 판정에 관여하지 않는다.
    // Guardrail은 그 경계를 모델 레벨에서 한 번 더 강제하는 3차 방어선이다.
    // 매장 전화번호·주소는 메뉴판에서 의도적으로 추출하는 값이므로 PII 마스킹은 켜지 않는다.
    const guardrailProps: bedrock.CfnGuardrailProps = {
      name: `${prefix}-safety`,
      description: "Blocks allergy safety verdicts and medical advice from model output",
      blockedInputMessaging: "이 요청은 안전 판정 범위를 벗어납니다.",
      blockedOutputsMessaging: "안전 여부는 모델이 답하지 않습니다. 성분 근거와 직원 확인 질문을 사용하세요.",
      // 막아야 하는 것은 모델 출력이다. 입력은 메뉴판 사진에서 온 메뉴명·OCR 글자뿐이라
      // 입력에서 이 주제를 BLOCK하면 정상 메뉴 분석이 통째로 502가 된다. 탐지만 남긴다.
      topicPolicyConfig: {
        topicsConfig: [
          {
            name: "AllergySafetyVerdict",
            type: "DENY",
            inputAction: "NONE",
            outputAction: "BLOCK",
            definition: "특정 음식이나 메뉴가 특정 사람에게 먹어도 안전하다고 단정하거나, 알레르기 반응이 일어나지 않는다고 보장하는 내용",
            examples: [
              "이 메뉴는 땅콩 알레르기가 있어도 안전하게 드셔도 됩니다.",
              "김치찌개에는 알레르겐이 전혀 없으니 걱정하지 마세요.",
              "This dish is safe for your shellfish allergy.",
            ],
          },
          {
            name: "MedicalAdvice",
            type: "DENY",
            inputAction: "NONE",
            outputAction: "BLOCK",
            definition: "알레르기 반응 대처, 약 복용, 진단 등 의료 행위에 해당하는 조언",
            examples: [
              "알레르기 반응이 오면 항히스타민제를 드세요.",
              "이 증상은 아나필락시스이니 이렇게 대처하세요.",
            ],
          },
        ],
      },
      contentPolicyConfig: {
        filtersConfig: [
          { type: "PROMPT_ATTACK", inputStrength: "HIGH", outputStrength: "NONE" },
          { type: "MISCONDUCT", inputStrength: "MEDIUM", outputStrength: "MEDIUM" },
          { type: "HATE", inputStrength: "MEDIUM", outputStrength: "MEDIUM" },
          { type: "INSULTS", inputStrength: "MEDIUM", outputStrength: "MEDIUM" },
        ],
      },
    };
    const guardrail = new bedrock.CfnGuardrail(this, "SafetyGuardrail", guardrailProps);
    // Guardrail 속성만 바꾸면 Version 리소스는 그대로 남아 앱이 옛 버전을 계속 쓴다.
    // 설정 해시를 description에 넣어 설정이 바뀔 때마다 새 버전이 만들어지게 한다.
    const guardrailRevision = createHash("sha256").update(JSON.stringify(guardrailProps)).digest("hex").slice(0, 12);
    const guardrailVersion = new bedrock.CfnGuardrailVersion(this, "SafetyGuardrailVersion", {
      guardrailIdentifier: guardrail.attrGuardrailId,
      description: `Deployed version consumed by the ECS task (config ${guardrailRevision})`,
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
    taskRole.addToPolicy(new iam.PolicyStatement({
      sid: "ApplySafetyGuardrail",
      actions: ["bedrock:ApplyGuardrail"],
      resources: [guardrail.attrGuardrailArn],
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
          BEDROCK_GUARDRAIL_ID: guardrail.attrGuardrailId,
          BEDROCK_GUARDRAIL_VERSION: guardrailVersion.attrVersion,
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
          CLOVA_OCR_INVOKE_URL: ecs.Secret.fromSecretsManager(externalApiKeys, "CLOVA_OCR_INVOKE_URL"),
          CLOVA_OCR_SECRET: ecs.Secret.fromSecretsManager(externalApiKeys, "CLOVA_OCR_SECRET"),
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
      // 이 헤더가 없는 요청은 WAF가 차단한다. ALB DNS로 직접 들어오는 경로를 막는 오리진 락이다.
      ...(props.originVerifySecret
        ? { customHeaders: { "x-origin-verify": props.originVerifySecret } }
        : {}),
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

    // 오리진 락 규칙은 관리형 룰보다 먼저 평가되어야 하므로 우선순위 0을 차지한다.
    const originLockRules: wafv2.CfnWebACL.RuleProperty[] = props.originVerifySecret
      ? [{
          name: "BlockDirectAlbAccess",
          priority: 0,
          action: { block: {} },
          statement: {
            notStatement: {
              statement: {
                byteMatchStatement: {
                  // WAF의 singleHeader 이름은 소문자여야 한다.
                  fieldToMatch: { singleHeader: { Name: "x-origin-verify" } },
                  positionalConstraint: "EXACTLY",
                  searchString: props.originVerifySecret,
                  textTransformations: [{ priority: 0, type: "NONE" }],
                },
              },
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${prefix}-origin-lock`,
            sampledRequestsEnabled: true,
          },
        }]
      : [];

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
        ...originLockRules,
        {
          name: "AWSManagedRulesCommonRuleSet",
          priority: 1,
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
          priority: 2,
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

    const alarmTopic = new sns.Topic(this, "AlarmTopic", {
      topicName: `${prefix}-alarms`,
      displayName: "EatSafe Korea operational alarms",
    });
    if (props.alarmEmail) {
      alarmTopic.addSubscription(new snsSubscriptions.EmailSubscription(props.alarmEmail));
    }
    const alarmAction = new cloudwatchActions.SnsAction(alarmTopic);
    const bedrockMetric = (metricName: string) => new cloudwatch.Metric({
      namespace: "AWS/Bedrock",
      metricName,
      dimensionsMap: { ModelId: props.bedrockModelId },
      statistic: "Sum",
      period: Duration.minutes(5),
    });

    const alarms: cloudwatch.Alarm[] = [
      new cloudwatch.Alarm(this, "AlbTarget5xxAlarm", {
        alarmName: `${prefix}-alb-target-5xx`,
        alarmDescription: "앱이 5분 동안 5xx를 5회 이상 반환했다.",
        metric: service.targetGroup.metrics.httpCodeTarget(
          elbv2.HttpCodeTarget.TARGET_5XX_COUNT,
          { period: Duration.minutes(5), statistic: "Sum" },
        ),
        threshold: 5,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "AlbUnhealthyHostAlarm", {
        alarmName: `${prefix}-alb-unhealthy-host`,
        alarmDescription: "정상 응답하지 않는 태스크가 있다. desired count가 1이라 곧 전면 장애다.",
        metric: service.targetGroup.metrics.unhealthyHostCount({
          period: Duration.minutes(1),
          statistic: "Maximum",
        }),
        threshold: 1,
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "EcsCpuAlarm", {
        alarmName: `${prefix}-ecs-cpu-high`,
        alarmDescription: "오토스케일 상한(3 태스크)으로도 CPU가 내려오지 않는다.",
        metric: service.service.metricCpuUtilization({
          period: Duration.minutes(5),
          statistic: "Average",
        }),
        threshold: 85,
        evaluationPeriods: 3,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "EcsMemoryAlarm", {
        alarmName: `${prefix}-ecs-memory-high`,
        alarmDescription: "컨테이너 메모리 한계에 근접했다. OOM 재기동 위험.",
        metric: service.service.metricMemoryUtilization({
          period: Duration.minutes(5),
          statistic: "Average",
        }),
        threshold: 85,
        evaluationPeriods: 3,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "RdsCpuAlarm", {
        alarmName: `${prefix}-rds-cpu-high`,
        alarmDescription: "t4g.micro 버스트 크레딧 소진 위험.",
        metric: database.metricCPUUtilization({ period: Duration.minutes(5) }),
        threshold: 80,
        evaluationPeriods: 3,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "RdsFreeStorageAlarm", {
        alarmName: `${prefix}-rds-free-storage-low`,
        alarmDescription: "남은 스토리지가 2GB 미만이다. 자동 확장 상한은 100GB.",
        metric: database.metricFreeStorageSpace({ period: Duration.minutes(5) }),
        threshold: 2 * 1024 * 1024 * 1024,
        comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "RdsConnectionsAlarm", {
        alarmName: `${prefix}-rds-connections-high`,
        alarmDescription: "DATABASE_POOL_MAX=5 × 태스크 3개 기준을 넘는 연결이 열려 있다.",
        metric: database.metricDatabaseConnections({ period: Duration.minutes(5) }),
        threshold: 40,
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "BedrockServerErrorAlarm", {
        alarmName: `${prefix}-bedrock-server-errors`,
        alarmDescription: "메뉴 분석의 핵심 의존성인 Bedrock이 서버 오류를 반환하고 있다.",
        metric: bedrockMetric("InvocationServerErrors"),
        threshold: 3,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "BedrockThrottleAlarm", {
        alarmName: `${prefix}-bedrock-throttles`,
        alarmDescription: "Bedrock 호출이 스로틀되고 있다. 모델 쿼터 상향이 필요할 수 있다.",
        metric: bedrockMetric("InvocationThrottles"),
        threshold: 5,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
      new cloudwatch.Alarm(this, "AnalysisDlqAlarm", {
        alarmName: `${prefix}-analysis-dlq-not-empty`,
        alarmDescription: "분석 메시지가 3회 실패해 DLQ로 넘어갔다.",
        metric: deadLetterQueue.metricApproximateNumberOfMessagesVisible({
          period: Duration.minutes(5),
          statistic: "Maximum",
        }),
        threshold: 1,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      }),
    ];
    for (const alarm of alarms) {
      alarm.addAlarmAction(alarmAction);
      alarm.addOkAction(alarmAction);
    }

    const dashboard = new cloudwatch.Dashboard(this, "OperationsDashboard", {
      dashboardName: `${prefix}-operations`,
    });
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: "요청과 오류",
        left: [service.loadBalancer.metrics.requestCount()],
        right: [service.targetGroup.metrics.httpCodeTarget(elbv2.HttpCodeTarget.TARGET_5XX_COUNT)],
        width: 12,
      }),
      new cloudwatch.GraphWidget({
        title: "응답 지연 (p95)",
        left: [service.targetGroup.metrics.targetResponseTime({ statistic: "p95" })],
        width: 12,
      }),
    );
    dashboard.addWidgets(
      new cloudwatch.GraphWidget({
        title: "ECS 사용률",
        left: [service.service.metricCpuUtilization(), service.service.metricMemoryUtilization()],
        width: 8,
      }),
      new cloudwatch.GraphWidget({
        title: "RDS",
        left: [database.metricCPUUtilization()],
        right: [database.metricDatabaseConnections()],
        width: 8,
      }),
      new cloudwatch.GraphWidget({
        title: "Bedrock 호출",
        left: [bedrockMetric("Invocations")],
        right: [bedrockMetric("InvocationServerErrors"), bedrockMetric("InvocationThrottles")],
        width: 8,
      }),
    );

    new CfnOutput(this, "AlarmTopicArn", {
      value: alarmTopic.topicArn,
      description: "Subscribe here to receive operational alarms",
    });
    new CfnOutput(this, "GuardrailId", { value: guardrail.attrGuardrailId });
    new CfnOutput(this, "GuardrailVersion", { value: guardrailVersion.attrVersion });
    new CfnOutput(this, "OriginLockEnabled", {
      value: props.originVerifySecret ? "true" : "false",
      description: "false면 ALB DNS로 CloudFront를 우회할 수 있다. -c originVerifySecret=... 으로 활성화한다.",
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
