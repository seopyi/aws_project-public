# EatSafe Korea AWS Infrastructure

AWS CDK(TypeScript)로 발표·MVP 단계에 맞춘 단일 EC2 런타임과 GitHub OIDC 배포 역할을 관리한다. 서울 리전(`ap-northeast-2`)에 실제 배포해 공개 URL, DB, 외부 연동, 백업과 오리진 차단까지 검증했다.

## 현재 배포 경로

```text
사용자 → CloudFront(HTTPS) → EC2 t3.small:80 → Nginx → Next.js Docker
                                                  ├─ PostgreSQL 16 Docker + 30GB GP3
                                                  ├─ Bedrock / Polly
                                                  ├─ Secrets Manager
                                                  ├─ CloudWatch Logs / Alarms
                                                  └─ S3 일일 pg_dump 백업(14일 보존)
```

- EC2 한 대와 EIP만 상시 실행하며 ALB, ECS/Fargate, RDS, WAF, NAT Gateway는 사용하지 않는다.
- CloudFront만 아는 `x-origin-verify` 헤더를 Nginx가 검사한다. EC2 IP 직접 요청은 403이다.
- 인바운드는 80만 열고 22(SSH), 5432(PostgreSQL)는 열지 않는다. 운영 접속과 배포는 SSM을 사용한다.
- Nginx는 요청률을 제한하고, 새 앱 컨테이너가 헬스체크를 통과한 뒤 프록시 포트를 전환한다.
- PostgreSQL 자격증명과 외부 API 키는 Secrets Manager에 저장한다. 앱 시작 시 migration과 K-food seed를 멱등 적용한다.
- 매일 18:17 UTC에 `pg_dump`를 S3로 보내며 14일 뒤 자동 만료한다. 새 빈 DB는 가장 최근 백업을 자동 복원하고 SSM 배포 기록은 30일 보존한다.
- EC2 상태·CPU 알람, 2주 로그 보존, 주 1회 SSM 패치 준수 스캔을 사용한다.

이 구조는 트래픽이 적고 짧은 장애를 허용하는 MVP의 비용 최적화안이다. 서버 장애를 허용할 수 없거나 CPU·DB 연결 수가 실제로 한계에 도달하면 ALB+ECS와 RDS Multi-AZ로 분리한다.

## 최초 배포와 갱신

필수 준비물은 Node.js 22, Docker, AWS CLI 로그인, 배포 권한과 서울 리전의 Bedrock 모델 사용 권한이다.

```powershell
.\scripts\deploy-aws-mvp.ps1 -Profile 내_AWS_프로필 -SyncSecrets
```

GitHub CLI가 로그인되어 있으면 OIDC 배포 변수까지 등록할 수 있다.

```powershell
.\scripts\deploy-aws-mvp.ps1 `
  -Profile 내_AWS_프로필 `
  -SyncSecrets `
  -ConfigureGitHubVariables
```

스크립트는 앱·인프라 테스트, CDK bootstrap/deploy, `.env`의 외부 키 동기화, SSM 컨테이너 배포와 공개 `/api/health` 확인을 순서대로 수행한다. 이후 `main` 푸시도 `.github/workflows/deploy-aws.yml`에서 같은 MVP 스택을 갱신한다. GitHub에는 장기 AWS 액세스 키를 저장하지 않고 OIDC 단기 자격 증명을 사용한다.

## 스택과 수동 검증

- `EatSafeMvpStack`: CloudFront, EC2/EIP/EBS, S3 백업, Secrets Manager, Bedrock Guardrail, CloudWatch, SSM
- `EatSafeCicdStack`: GitHub OIDC Provider(선택)와 `main` 브랜치 전용 배포 역할
- `EatSafeApplicationStack`: ALB/ECS/RDS 확장용 레거시 정의. 현재 계정의 배포본은 비용 절감을 위해 제거했다.

```powershell
npm run check
npm run infra:check
npm run infra:synth
```

운영 확인 항목은 다음과 같다.

```powershell
Invoke-RestMethod https://배포_URL/api/health
Invoke-RestMethod https://배포_URL/api/integrations/health
```

SSM으로 `/opt/eatsafe/backup.sh`를 실행한 뒤 출력된 `BackupBucketName/postgres/`에 dump가 생성되는지 확인한다. EC2 IP 직접 요청은 403이어야 한다.

## 비용과 한계

- 상시 비용의 중심은 `t3.small`, 30GB GP3와 공인 IPv4다. 트래픽이 적으면 Secrets Manager, CloudWatch, S3와 CloudFront는 소액이다.
- 서울 리전 공개 가격 기준 월 약 27~32달러, 환율·부가세를 포함하면 대략 4만~5만 원을 예상한다. Bedrock, Polly와 데이터 전송은 사용량에 따라 추가된다.
- 단일 EC2이므로 인스턴스·AZ 장애 시 서비스가 중단될 수 있고 PostgreSQL도 같은 장애 영역에 있다. 대신 S3 백업으로 복구 경로를 확보한다.
- 사용자 지정 도메인과 ACM 인증서는 범위에서 제외해 CloudFront 기본 도메인을 사용한다.
- 확장은 “미리 서비스 추가”가 아니라 측정값으로 결정한다. CPU 70% 지속, 메모리/DB 연결 압박, 허용할 수 없는 장애 시간이 확인되면 앱→ECS, DB→RDS 순서로 분리한다.
