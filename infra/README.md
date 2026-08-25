# EatSafe Korea AWS Infrastructure

AWS CDK(TypeScript)가 현재 Next.js Docker 앱과 CI/CD 역할을 한 번에 생성합니다.

## 실제 배포되는 경로

```text
사용자 → CloudFront → 공개 ALB + WAF → ECS Fargate → RDS PostgreSQL
                                      ├─ Bedrock / Polly
                                      ├─ Secrets Manager
                                      └─ CloudWatch Logs
```

RDS PostgreSQL은 private isolated subnet에 두고 ECS 보안 그룹에서만 5432 포트를 허용합니다. 생성된 DB 사용자·암호는 Secrets Manager가 보관하며 ECS에는 표준 `PG*` 환경변수로 주입합니다. 앱 시작 시 SQL migration과 실제 K-food seed를 멱등 적용합니다. S3와 SQS/DLQ는 이미지·비동기 분석 확장 지점이며 현재 동기 API의 주 저장소는 아닙니다.

## 최초 1회 배포

필수 준비물은 Node.js 22, Docker, AWS CLI 로그인, 배포 가능한 AWS 권한입니다. Bedrock 모델 사용 가능 여부도 대상 계정의 서울 리전에서 확인해야 합니다.

```powershell
.\scripts\deploy-aws.ps1 -Profile 내_AWS_프로필 -SyncSecrets
```

GitHub CLI가 로그인되어 있다면 저장소 변수까지 등록할 수 있습니다.

```powershell
.\scripts\deploy-aws.ps1 `
  -Profile 내_AWS_프로필 `
  -SyncSecrets `
  -ConfigureGitHubVariables
```

AWS 계정에 GitHub Actions OIDC Provider가 이미 하나 있다면 그 ARN을 전달합니다.

```powershell
.\scripts\deploy-aws.ps1 `
  -Profile 내_AWS_프로필 `
  -GitHubOidcProviderArn arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com
```

이후 `main` 브랜치 푸시는 `.github/workflows/deploy-aws.yml`이 애플리케이션 검사, 프로덕션 빌드, CDK 테스트·합성, Docker 빌드를 통과한 경우에만 두 스택을 갱신하고 `/api/health`를 확인합니다. 장기 AWS 액세스 키는 GitHub에 저장하지 않고 OIDC 단기 자격 증명을 사용합니다.

## 수동 검증

```powershell
npm run infra:check
npm run infra:synth
```

`cdk synth`는 실제 AWS를 변경하지 않습니다. 실제 배포는 다음 두 CloudFormation 스택을 만듭니다.

- `EatSafeCicdStack`: GitHub OIDC Provider(선택), main 브랜치 전용 배포 역할
- `EatSafeApplicationStack`: CloudFront, WAF, ALB, ECS, RDS PostgreSQL, S3, SQS/DLQ, Secrets Manager, CloudWatch

## 비용과 한계

- NAT Gateway 없이 공개 서브넷의 Fargate 태스크를 사용해 데모 비용을 줄였습니다.
- ALB, Fargate, WAF, RDS는 요청이 없어도 비용이 발생할 수 있습니다. 현재 RDS는 발표용 단일 `db.t4g.micro`, 20GB GP3, 7일 백업이며 운영 전 실제 부하·복구 요구에 맞춰야 합니다.
- 이전 EFS·DynamoDB 스택을 이미 배포했다면 `RETAIN` 정책으로 물리 리소스가 남을 수 있으므로 전환 확인 후 AWS 콘솔에서 비용과 삭제 대상을 별도로 점검해야 합니다.
- 사용자 지정 도메인과 ACM 인증서는 범위에서 제외했으며 CloudFront 기본 도메인을 출력합니다.
- 실제 AWS 배포 성공 여부와 Bedrock 호출 품질은 계정 자격 증명이 없는 로컬 검사만으로 증명할 수 없습니다.
