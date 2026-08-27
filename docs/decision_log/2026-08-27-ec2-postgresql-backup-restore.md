# EC2 PostgreSQL 전체 데이터 이관과 검증 가능한 S3 복구 경로

> 이 기록은 [표준 PostgreSQL 공통 데이터 계층](2026-08-21-standard-postgresql-supabase-rds.md)의 실제 AWS 검증을 보완한다. 현재 계정의 데모 런타임은 해당 문서에서 계획한 RDS가 아니라 EC2 로컬 PostgreSQL이므로 운영 경계를 별도로 기록한다.

## Problem

로컬 Docker PostgreSQL에는 서울 관광 음식점·메뉴와 메뉴젠 참조 데이터가 적재돼 있었지만, 실제 `EatSafeMvpStack`의 EC2 PostgreSQL에는 기본 카탈로그만 있었다. 또한 EC2 루트 EBS는 인스턴스 종료 시 삭제되며 기존 자동 백업은 복원 절차와 무결성 검사가 없었다. 백업 스크립트에는 DB 비밀번호가 평문으로 포함돼 있었다.

## Evidence

- 로컬 DB 크기: 629,152,791바이트(약 600MB).
- 이관 전 배포 DB 크기: 13,294,615바이트.
- 이관 전 배포 DB의 서울 관광 식당·메뉴와 메뉴젠 음식 행 수: 모두 0.
- EC2 루트 볼륨 `DeleteOnTermination`: `true`; 서버 가용 공간 약 27GB.
- 기존 S3 백업 파일 크기: 829,654바이트; 체크섬 파일과 복원 도구는 없었다.
- 기존 cron은 매일 18:17 UTC에 실행되지만 비밀번호가 생성된 스크립트 본문에 포함됐다.

## Goal

로컬의 검증된 전체 PostgreSQL 데이터를 실제 배포 환경에서 사용하고, EC2 교체나 DB 손상 시 S3 백업을 검증한 뒤 복원할 수 있는 반복 가능한 절차를 만든다.

## Requirements

- 기존 배포 DB를 덮어쓰기 전에 복구 가능한 백업을 만든다.
- 전체 복원은 한 PostgreSQL 트랜잭션으로 실행한다.
- 백업마다 SHA-256 체크섬과 `pg_restore --list` 검증을 남긴다.
- 백업 스크립트와 로그에 DB 비밀번호를 포함하지 않는다.
- 실제 복원 명령은 명시적 승인 없이는 실행되지 않아야 한다.
- 기존 CloudFront 공개 URL과 DB 기반 API가 작업 후 정상이어야 한다.

## Alternatives

1. 로컬 seed 스크립트를 서버에서 다시 실행: 공공 원본 재다운로드 시간과 제공기관 장애에 다시 의존하며 로컬에서 검증한 정확한 snapshot과 달라질 수 있다.
2. EC2 EBS snapshot만 사용: 전체 서버 복구에는 유리하지만 PostgreSQL 논리 검증과 선택적 DB 복원이 어렵다.
3. 즉시 RDS로 이전: 장기 운영에는 적합하지만 현재 데모 스택과 비용·네트워크를 동시에 변경해 발표 직전 위험이 크다.
4. PostgreSQL custom dump + S3 + 체크섬: 현재 구조를 유지하면서 데이터 snapshot과 복구 절차를 직접 검증할 수 있다.

## Decision

네 번째 안을 단기 복구 경로로 선택했다. 로컬 DB를 `pg_dump -Fc --no-owner --no-acl`로 내보내 S3에 전송하고, 서버의 기존 DB를 별도로 백업한 뒤 `pg_restore --clean --single-transaction`으로 교체했다.

운영 백업은 DB 컨테이너의 로컬 소켓을 사용해 비밀번호 없이 실행한다. 백업 파일과 SHA-256 sidecar를 S3에 함께 저장하고 업로드 크기와 PostgreSQL archive 목차를 검증한다. 복원 도구는 기본적으로 `--verify-only`이며 실제 실행 시 사전 백업, 앱 중지, 단일 트랜잭션 복원, 앱 health 대기를 수행한다.

S3 버전 관리를 활성화하고 `postgres/` 백업은 14일, `imports/` 이관 원본은 30일 보존한다. DB 비밀번호는 Secrets Manager에서 새 임의 값으로 회전하고, 서버 파일에는 권한이 제한된 앱 환경 파일 외에 값이 남지 않도록 백업 스크립트를 교체했다.

## Trade-offs

- logical dump는 스키마와 데이터를 함께 재현하지만 데이터가 커질수록 백업·복원 시간이 늘어난다.
- 14일 보존은 데모 비용을 줄이지만 장기 감사나 월 단위 복구에는 짧다.
- S3 백업은 EC2 소실에서 데이터를 보호하지만 새 인스턴스 생성과 애플리케이션 재배포까지 자동화하지 않는다.
- RDS의 PITR·Multi-AZ 대신 단일 EC2 PostgreSQL을 유지하므로 장애 중 서비스 중단 가능성이 남는다.

## User Contribution

사용자가 로컬 Docker 데이터가 실제 배포에서도 동작해야 한다는 우선순위를 정했고, 발표뿐 아니라 장애에 대비한 준비도 요청했다.

## AI Assistance

Codex가 로컬·배포 DB 행 수와 용량, EC2 저장장치, S3 정책, cron과 컨테이너 상태를 점검했다. 전체 데이터 이관, 백업·복원·비밀번호 회전 도구 구현, AWS 적용, 오류 원인 분석과 재검증, 이 기록 작성을 수행했다.

## Implementation

- 서버 백업: [../../scripts/aws/ec2-postgres-backup.sh](../../scripts/aws/ec2-postgres-backup.sh)
- 서버 복원: [../../scripts/aws/ec2-postgres-restore.sh](../../scripts/aws/ec2-postgres-restore.sh)
- 복구 도구 설치: [../../scripts/aws/install-ec2-postgres-recovery.ps1](../../scripts/aws/install-ec2-postgres-recovery.ps1)
- 수동 백업: [../../scripts/aws/invoke-ec2-postgres-backup.ps1](../../scripts/aws/invoke-ec2-postgres-backup.ps1)
- 검증·복원 호출: [../../scripts/aws/invoke-ec2-postgres-restore.ps1](../../scripts/aws/invoke-ec2-postgres-restore.ps1)
- 비밀번호 회전: [../../scripts/aws/rotate-ec2-postgres-password.ps1](../../scripts/aws/rotate-ec2-postgres-password.ps1)
- 실행 방법: [../../scripts/aws/README.md](../../scripts/aws/README.md)

## Verification

- 전체 이관 덤프: 69,269,425바이트, SHA-256 검증 성공.
- 이관 후 배포 DB 크기: 576,068,631바이트.
- 배포 데이터: 공식 메뉴 800, 번역 4,000, 레시피 537, 레시피 재료 5,933, 메뉴젠 음식 3,250, 서울 관광 식당 32,250, 서울 관광 메뉴 873,117, 런타임 메뉴 377.
- 실제 전체 복원: S3 다운로드, checksum, archive 검사, 단일 트랜잭션 restore, 앱 재시작 성공.
- 개선된 자동 백업: 69,270,357바이트 dump와 SHA-256 sidecar 생성 성공.
- 개선된 복원 도구 `--verify-only`: checksum과 archive 검사 성공.
- DB 비밀번호 회전: Secrets Manager, PostgreSQL 역할, 새 앱 컨테이너 교체 성공.
- 평문 자격증명 패턴 검사: 개선된 백업 스크립트에서 발견되지 않음.
- 공개 `/api/health`: HTTP 200, DB 정상, 공식 메뉴 800, 메뉴젠 음식 3,250·재료 22,582 확인.
- 공개 일본어 `육회` 카탈로그 및 메뉴젠 `김치찌개` 검색: HTTP 200.
- S3 버전 관리: Enabled. `postgres/` 14일, `imports/` 30일 보존 정책 확인.
- 운영 부하 중 백업 영향: Not measured.
- 실제 EC2 전체 소실 후 새 인스턴스 복구 시간: Pending.

## Result

로컬에서만 존재하던 전체 데이터가 실제 배포 DB에서 조회되며 공개 API가 이를 사용한다. 매일 생성되는 백업은 내용 검증이 가능한 checksum과 함께 저장되고, 실제 DB를 변경하지 않는 복구 사전 검증과 승인 기반 복원 경로가 생겼다.

## Failed Attempts and Changes

- 첫 설치에서는 cron 환경 변수에 `export`가 없어 수동 백업이 실행되지 않았다. 환경 파일을 export 형식으로 수정하고 실제 전체 백업으로 재검증했다.
- 첫 비밀번호 회전은 기존 `deploy.sh`를 인수 없이 호출해 앱 재생성 단계에서 실패했다. PostgreSQL 변경과 자동 롤백은 각각 성공했고 공개 health는 유지됐다. 현재 컨테이너의 이미지·포트·로그 설정을 복제하는 전용 교체 방식으로 변경한 뒤 회전에 성공했다.

## Remaining Risks

- 현재 저장소의 `EatSafeApplicationStack`은 ECS/RDS를 정의하지만 실제 계정의 `EatSafeMvpStack`은 EC2 로컬 PostgreSQL이다. 스택 소스와 저장소의 일치 작업은 Pending이다.
- CloudFormation에서 EC2가 교체될 때 최신 dump를 자동 선택해 복원하는 부트스트랩은 아직 검증하지 않았다.
- 실제 앱 쓰기 트래픽 중 전체 복원의 정확한 중단 시간과 RTO/RPO는 측정하지 않았다.
- 장기 운영에서는 RDS 자동 백업·PITR·Multi-AZ 또는 별도 EBS snapshot 정책을 검토해야 한다.

## Retrospective

데이터 적재 성공만 확인했다면 현재 데모는 동작해도 EC2 교체 시 복구 근거가 남지 않았을 것이다. 실제 백업을 생성하고 checksum 검증과 restore 경로를 실행해 보면서 평문 자격증명과 환경 전달 오류를 발견했다. 발표에서는 이를 완전한 무중단 운영으로 표현하지 않고, “전체 데이터 이관과 검증 가능한 일일 백업·복구 절차를 실제 AWS에서 확인했다”고 설명하는 것이 정확하다.
