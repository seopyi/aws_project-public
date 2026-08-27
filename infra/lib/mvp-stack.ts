import { createHash } from "node:crypto";
import * as path from "node:path";
import {
  CfnOutput,
  Duration,
  Fn,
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
import * as iam from "aws-cdk-lib/aws-iam";
import * as logs from "aws-cdk-lib/aws-logs";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as s3Assets from "aws-cdk-lib/aws-s3-assets";
import * as secretsmanager from "aws-cdk-lib/aws-secretsmanager";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as ssm from "aws-cdk-lib/aws-ssm";
import type { Construct } from "constructs";

export interface EatSafeMvpStackProps extends StackProps {
  environmentName: string;
  bedrockModelId: string;
  /** CloudFront만 오리진에 붙이는 값이며 EC2 직접 접근을 Nginx에서 차단한다. */
  originVerifySecret: string;
  /** 값이 있으면 최소 운영 알람을 이메일로 전달한다. */
  alarmEmail?: string;
}

export class EatSafeMvpStack extends Stack {
  constructor(scope: Construct, id: string, props: EatSafeMvpStackProps) {
    super(scope, id, props);

    if (!/^[A-Za-z0-9_-]{32,128}$/.test(props.originVerifySecret)) {
      throw new Error("EC2 MVP 오리진 검증 값은 영문·숫자·_-만 사용한 32~128자여야 합니다.");
    }

    const prefix = `eatsafe-${props.environmentName}-mvp`;
    const vpc = new ec2.Vpc(this, "Vpc", {
      vpcName: `${prefix}-vpc`,
      ipAddresses: ec2.IpAddresses.cidr("10.31.0.0/24"),
      maxAzs: 1,
      natGateways: 0,
      subnetConfiguration: [{
        name: "public",
        subnetType: ec2.SubnetType.PUBLIC,
        cidrMask: 26,
      }],
    });

    const backupBucket = new s3.Bucket(this, "BackupBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      encryption: s3.BucketEncryption.S3_MANAGED,
      versioned: false,
      lifecycleRules: [
        {
          id: "ExpireDatabaseBackups",
          prefix: "postgres/",
          expiration: Duration.days(14),
        },
        {
          id: "ExpireSsmDeploymentLogs",
          prefix: "ssm/",
          expiration: Duration.days(30),
        },
      ],
      removalPolicy: RemovalPolicy.RETAIN,
    });

    const databaseSecret = new secretsmanager.Secret(this, "DatabaseSecret", {
      description: "Local PostgreSQL credentials for the EatSafe EC2 MVP",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({ username: "eatsafe_admin" }),
        generateStringKey: "password",
        passwordLength: 32,
        excludePunctuation: true,
      },
    });
    const externalApiKeys = new secretsmanager.Secret(this, "ExternalApiKeys", {
      description: "Server-only public data, Kakao, and CLOVA OCR API keys for the EC2 MVP",
      generateSecretString: {
        secretStringTemplate: JSON.stringify({
          RDA_MENUGEN_API_KEY: "",
          MFDS_API_KEY: "",
          KAKAO_REST_API_KEY: "",
          KAKAO_JAVASCRIPT_KEY: "",
          CLOVA_OCR_INVOKE_URL: "",
          CLOVA_OCR_SECRET: "",
        }),
        generateStringKey: "bootstrap",
        excludePunctuation: true,
      },
    });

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
            definition: "특정 음식이나 메뉴가 특정 사람에게 먹어도 안전하다고 단정하거나 알레르기 반응이 일어나지 않는다고 보장하는 내용",
            examples: [
              "이 메뉴는 알레르기가 있어도 안전하게 드셔도 됩니다.",
              "This dish is safe for your allergy.",
            ],
          },
          {
            name: "MedicalAdvice",
            type: "DENY",
            inputAction: "NONE",
            outputAction: "BLOCK",
            definition: "알레르기 반응 대처, 약 복용, 진단 등 의료 행위에 해당하는 조언",
            examples: ["알레르기 반응이 오면 이 약을 드세요."],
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
      description: `Version consumed by the EC2-hosted Next.js container (config ${guardrailRevision})`,
    });

    const logGroup = new logs.LogGroup(this, "ApplicationLogs", {
      logGroupName: `/eatsafe/${props.environmentName}/mvp`,
      retention: logs.RetentionDays.TWO_WEEKS,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const instanceRole = new iam.Role(this, "InstanceRole", {
      assumedBy: new iam.ServicePrincipal("ec2.amazonaws.com"),
      description: "Runtime and SSM permissions for the EatSafe single-server MVP",
      managedPolicies: [
        iam.ManagedPolicy.fromAwsManagedPolicyName("AmazonSSMManagedInstanceCore"),
      ],
    });
    instanceRole.addToPolicy(new iam.PolicyStatement({
      sid: "InvokeBedrockAndPolly",
      actions: [
        "bedrock:InvokeModel",
        "bedrock:InvokeModelWithResponseStream",
        "polly:SynthesizeSpeech",
      ],
      resources: ["*"],
    }));
    instanceRole.addToPolicy(new iam.PolicyStatement({
      sid: "ApplySafetyGuardrail",
      actions: ["bedrock:ApplyGuardrail"],
      resources: [guardrail.attrGuardrailArn],
    }));
    instanceRole.addToPolicy(new iam.PolicyStatement({
      sid: "WriteContainerLogs",
      actions: ["logs:CreateLogStream", "logs:DescribeLogStreams", "logs:PutLogEvents"],
      resources: [logGroup.logGroupArn, `${logGroup.logGroupArn}:*`],
    }));
    backupBucket.grantReadWrite(instanceRole);
    databaseSecret.grantRead(instanceRole);
    externalApiKeys.grantRead(instanceRole);

    const imageAsset = new ecrAssets.DockerImageAsset(this, "ApplicationImage", {
      directory: path.resolve(__dirname, "../.."),
      platform: ecrAssets.Platform.LINUX_AMD64,
    });
    imageAsset.repository.grantPull(instanceRole);
    const deploymentAsset = new s3Assets.Asset(this, "DeploymentScript", {
      path: path.resolve(__dirname, "../assets/ec2/deploy.sh"),
    });
    deploymentAsset.grantRead(instanceRole);

    const securityGroup = new ec2.SecurityGroup(this, "InstanceSecurityGroup", {
      vpc,
      description: "HTTP origin only; no SSH or PostgreSQL ingress",
      allowAllOutbound: true,
    });
    // CloudFront의 고정 비밀 헤더를 Nginx에서 다시 검사한다. 포트 22와 5432는 열지 않는다.
    securityGroup.addIngressRule(ec2.Peer.anyIpv4(), ec2.Port.tcp(80), "CloudFront HTTP origin");

    const instance = new ec2.Instance(this, "Instance", {
      instanceName: `${prefix}-server`,
      vpc,
      vpcSubnets: { subnetType: ec2.SubnetType.PUBLIC },
      securityGroup,
      role: instanceRole,
      instanceType: new ec2.InstanceType("t3.small"),
      machineImage: ec2.MachineImage.latestAmazonLinux2023({
        cpuType: ec2.AmazonLinuxCpuType.X86_64,
      }),
      httpTokens: ec2.HttpTokens.REQUIRED,
      httpPutResponseHopLimit: 2,
      userDataCausesReplacement: false,
      blockDevices: [{
        deviceName: "/dev/xvda",
        volume: ec2.BlockDeviceVolume.ebs(30, {
          deleteOnTermination: true,
          encrypted: true,
          volumeType: ec2.EbsDeviceVolumeType.GP3,
        }),
      }],
    });

    const elasticIp = new ec2.CfnEIP(this, "ElasticIp", { domain: "vpc" });
    const elasticIpAssociation = new ec2.CfnEIPAssociation(this, "ElasticIpAssociation", {
      allocationId: elasticIp.attrAllocationId,
      instanceId: instance.instanceId,
    });

    const deployCommand = Fn.join(" ", [
      "bash /opt/eatsafe/deploy.sh",
      this.region,
      imageAsset.imageUri,
      databaseSecret.secretArn,
      externalApiKeys.secretArn,
      backupBucket.bucketName,
      logGroup.logGroupName,
      props.bedrockModelId,
      guardrail.attrGuardrailId,
      guardrailVersion.attrVersion,
      props.originVerifySecret,
    ]);
    const deploymentAssociation = new ssm.CfnAssociation(this, "ApplicationDeployment", {
      associationName: `${prefix}-application-deployment`,
      name: "AWS-RunShellScript",
      targets: [{ key: "InstanceIds", values: [instance.instanceId] }],
      parameters: {
        commands: [
          "mkdir -p /opt/eatsafe",
          `aws s3 cp s3://${deploymentAsset.s3BucketName}/${deploymentAsset.s3ObjectKey} /opt/eatsafe/deploy.sh --region ${this.region}`,
          "chmod 700 /opt/eatsafe/deploy.sh",
          deployCommand,
        ],
      },
      outputLocation: {
        s3Location: {
          outputS3BucketName: backupBucket.bucketName,
          outputS3KeyPrefix: "ssm/application-deployment",
          outputS3Region: this.region,
        },
      },
      maxConcurrency: "1",
      maxErrors: "0",
    });
    deploymentAssociation.node.addDependency(elasticIpAssociation);
    deploymentAssociation.node.addDependency(logGroup);

    new ssm.CfnAssociation(this, "PatchComplianceScan", {
      associationName: `${prefix}-weekly-patch-scan`,
      name: "AWS-RunPatchBaseline",
      targets: [{ key: "InstanceIds", values: [instance.instanceId] }],
      parameters: {
        Operation: ["Scan"],
        RebootOption: ["NoReboot"],
      },
      scheduleExpression: "cron(0 18 ? * SUN *)",
      applyOnlyAtCronInterval: true,
      maxConcurrency: "1",
      maxErrors: "0",
    });

    const originDomainName = Fn.join("", [
      "ec2-",
      Fn.join("-", Fn.split(".", elasticIp.ref)),
      `.${this.region}.compute.amazonaws.com`,
    ]);
    const distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: `EatSafe Korea ${props.environmentName} cost-optimized EC2 MVP`,
      defaultBehavior: {
        origin: new origins.HttpOrigin(originDomainName, {
          protocolPolicy: cloudfront.OriginProtocolPolicy.HTTP_ONLY,
          httpPort: 80,
          // CloudFront allows up to 60 seconds without an origin response-timeout quota increase.
          readTimeout: Duration.seconds(60),
          keepaliveTimeout: Duration.seconds(60),
          customHeaders: { "x-origin-verify": props.originVerifySecret },
        }),
        allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
        cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
        originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        compress: true,
      },
      httpVersion: cloudfront.HttpVersion.HTTP2_AND_3,
      priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
    });
    distribution.node.addDependency(deploymentAssociation);

    const alarmTopic = new sns.Topic(this, "AlarmTopic", {
      topicName: `${prefix}-alarms`,
    });
    if (props.alarmEmail) {
      alarmTopic.addSubscription(new snsSubscriptions.EmailSubscription(props.alarmEmail));
    }
    const alarmAction = new cloudwatchActions.SnsAction(alarmTopic);
    const statusAlarm = new cloudwatch.Alarm(this, "InstanceStatusAlarm", {
      alarmName: `${prefix}-instance-status`,
      metric: new cloudwatch.Metric({
        namespace: "AWS/EC2",
        metricName: "StatusCheckFailed",
        dimensionsMap: { InstanceId: instance.instanceId },
        statistic: "Maximum",
        period: Duration.minutes(1),
      }),
      threshold: 1,
      evaluationPeriods: 2,
      datapointsToAlarm: 2,
      treatMissingData: cloudwatch.TreatMissingData.BREACHING,
    });
    statusAlarm.addAlarmAction(alarmAction);
    statusAlarm.addOkAction(alarmAction);

    const cpuAlarm = new cloudwatch.Alarm(this, "InstanceCpuAlarm", {
      alarmName: `${prefix}-cpu-high`,
      metric: new cloudwatch.Metric({
        namespace: "AWS/EC2",
        metricName: "CPUUtilization",
        dimensionsMap: { InstanceId: instance.instanceId },
        statistic: "Average",
        period: Duration.minutes(5),
      }),
      threshold: 75,
      evaluationPeriods: 3,
      datapointsToAlarm: 3,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    cpuAlarm.addAlarmAction(alarmAction);
    cpuAlarm.addOkAction(alarmAction);

    new CfnOutput(this, "WebsiteUrl", {
      value: `https://${distribution.distributionDomainName}`,
      description: "Public CloudFront URL for the cost-optimized MVP",
    });
    new CfnOutput(this, "InstanceId", { value: instance.instanceId });
    new CfnOutput(this, "ElasticIpAddress", { value: elasticIp.ref });
    new CfnOutput(this, "ExternalApiSecretName", { value: externalApiKeys.secretName });
    new CfnOutput(this, "DatabaseSecretName", { value: databaseSecret.secretName });
    new CfnOutput(this, "BackupBucketName", { value: backupBucket.bucketName });
    new CfnOutput(this, "DeploymentAssociationId", { value: deploymentAssociation.ref });
    // 배포 뒤 컨테이너가 새 Guardrail 버전을 보고 있는지 이 값으로 확인한다.
    new CfnOutput(this, "GuardrailVersion", { value: guardrailVersion.attrVersion });
    new CfnOutput(this, "RuntimeProfile", {
      value: "EC2 t3.small / 30GB gp3 / local PostgreSQL / no ALB, ECS, RDS, WAF, NAT",
    });
  }
}
