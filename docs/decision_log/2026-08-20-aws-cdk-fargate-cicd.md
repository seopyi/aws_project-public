# Docker 앱을 보존하는 AWS CDK·ECS Fargate·OIDC CI/CD

> EFS JSON과 미사용 DynamoDB를 두는 단계적 저장 구조는 이후 [RDS PostgreSQL 공통 데이터 계층](2026-08-21-standard-postgresql-supabase-rds.md)으로 대체됐다. CloudFront·WAF·ALB·ECS·OIDC CI/CD 선택은 유지한다.

## Problem

일주일 일정에서 현재 Next.js Docker 앱에 여러 AWS SDK 저장소를 한꺼번에 붙이면 기능 회귀 위험이 크다. 동시에 발표에서는 AWS 인프라가 그림으로만 존재하지 않고 반복 배포 가능하며, 코드 변경이 검증 후 자동 반영되는 근거가 필요하다.

## Evidence

- 앱은 이미 Next.js standalone Docker 이미지와 `/api/health`를 제공한다.
- 현재 서버 상태는 JSON 파일에 저장되므로 상태 없는 Fargate에 그대로 올리면 재배포 시 데이터가 사라진다.
- Bedrock·Polly AWS SDK 어댑터는 이미 구현됐지만 S3·DynamoDB·SQS 애플리케이션 어댑터는 아직 없다.
- 로컬 AWS CLI에는 자격 증명이 없어 실제 계정 배포 결과는 측정할 수 없다.

## Goal

애플리케이션 변경을 최소화하면서 서울 리전에 재현 가능한 AWS 런타임과 main 브랜치 기반 CI/CD를 만든다. 현재 사용하는 리소스와 다음 단계용으로 생성만 한 리소스를 문서에서 구분한다.

## Requirements

- 최초 배포는 한 PowerShell 명령으로 bootstrap, 두 CDK 스택 배포, 선택적 비밀 동기화까지 수행한다.
- 장기 AWS 액세스 키를 GitHub에 저장하지 않는다.
- CI는 앱 테스트·빌드, CDK 테스트·합성, Docker 빌드 성공 후에만 배포한다.
- 현재 JSON 상태는 재배포 뒤에도 보존한다.
- 식당·알레르기 데이터가 완전하다고 가정하거나 미구현 데이터 경로를 구현 완료로 표현하지 않는다.

## Alternatives

1. EC2에 Docker Compose 배포: 가장 직접적이지만 서버 패치·프로세스·배포 롤백을 직접 관리해야 한다.
2. App Runner: 컨테이너 공개는 단순하지만 EFS로 기존 파일 상태를 보존하는 현재 요구와 맞지 않는다.
3. ECS Fargate + EFS + CDK: 현재 이미지를 유지하고 관리형 배포·확장·로그를 사용하면서 JSON 저장소를 단계적으로 교체할 수 있다.

## Decision

세 번째 안을 선택했다. CloudFront → Regional WAF → 공개 ALB → ECS Fargate를 런타임 경로로 정의하고 EFS Access Point를 `/app/runtime`에 마운트했다. NAT Gateway는 두지 않고 Fargate에 public IP를 부여해 데모 고정비를 줄였다. Secrets Manager가 외부 API 키를 공급하고 CloudWatch Logs·Container Insights가 런타임을 관측한다.

같은 스택이 S3 임시 이미지 버킷, DynamoDB 단일 테이블, SQS/DLQ를 생성하고 IAM과 환경변수를 연결하지만 현재 앱 데이터 경로에는 사용하지 않는다. 별도 CI/CD 스택은 `seopyi/aws_project`의 `main` subject만 신뢰하는 GitHub OIDC 역할을 만든다.

## Trade-offs

- EFS는 기존 앱 변경을 줄이지만 JSON 파일의 동시성 한계를 해결하지 않는다.
- public subnet Fargate는 NAT 비용을 피하지만 태스크에 public IP가 생긴다. 보안 그룹은 ALB 트래픽만 허용한다.
- ALB, Fargate, WAF, EFS는 사용량이 적어도 비용이 발생할 수 있다.
- S3·DynamoDB·SQS를 미리 만들면 전환 계약은 명확해지지만 사용하지 않는 리소스가 포함된다.
- GitHub OIDC는 장기 키를 제거하지만 최초 로컬 bootstrap과 역할 배포 권한은 여전히 필요하다.

## Implementation

- 애플리케이션 스택: [../../infra/lib/application-stack.ts](../../infra/lib/application-stack.ts)
- CI/CD 스택: [../../infra/lib/cicd-stack.ts](../../infra/lib/cicd-stack.ts)
- 최초 배포 자동화: [../../scripts/deploy-aws.ps1](../../scripts/deploy-aws.ps1)
- 지속 배포 워크플로: [../../.github/workflows/deploy-aws.yml](../../.github/workflows/deploy-aws.yml)
- 실행 방법과 비용 경계: [../../infra/README.md](../../infra/README.md)
- 발표용 운영 구조: [../presentation-architecture.md](../presentation-architecture.md)

## Verification

- 애플리케이션 TypeScript·단위 테스트: Passed, 55/55.
- 인프라 TypeScript·CDK assertions: Passed, 2/2.
- AWS 계정 조회 없는 `cdk synth`: Passed.
- Next.js production build: Passed.
- Docker image build: Passed.
- 빌드한 컨테이너 `/api/health`: Passed, `ok: true`.
- PowerShell 배포 스크립트 파서 검사: Passed.
- GitHub Actions 실행: Pending.
- 실제 AWS 배포·CloudFront health check: Pending, credentials unavailable.

## Result

현재 앱을 변경하지 않고도 AWS 환경 전체와 CI/CD를 코드로 재생성할 수 있는 경로가 생겼다. 이는 실제 배포 성공이나 성능 향상을 의미하지 않으며, 그 근거는 계정 배포 후 별도로 기록한다.

## Remaining Risks

- AWS 계정의 Bedrock 모델 접근, 서비스 할당량, 조직 SCP에 따라 최초 배포가 실패할 수 있다.
- 실제 비용, 부하, 롤링 배포 중 가용성, IAM 최소 권한은 운영 계정에서 검증해야 한다.
- S3·DynamoDB·SQS 전환 전에는 EFS JSON 상태가 단일 쓰기 경로라는 제약이 남는다.
