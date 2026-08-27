# EC2 PostgreSQL 백업·복구

현재 `EatSafeMvpStack`의 PostgreSQL은 EC2의 `eatsafe-postgres-data` Docker 볼륨에 저장된다. 인스턴스 교체에 대비해 전체 논리 백업을 S3에 보관하고, 체크섬 검증 후 복원할 수 있도록 다음 도구를 사용한다.

## 최초 설치 또는 갱신

```powershell
.\scripts\aws\install-ec2-postgres-recovery.ps1 -RunBackup
```

이 명령은 CloudFormation 출력에서 EC2와 백업 버킷을 찾고 다음을 적용한다.

- S3 버전 관리 활성화
- DB 백업 14일, 적재 원본 30일 보존 정책
- 비밀번호를 포함하지 않는 백업·복원 스크립트 설치
- 매일 18:17 UTC, 한국 시간 03:17 자동 백업
- 선택적 즉시 백업 및 SHA-256 검증 자료 생성

## 수동 백업

```powershell
.\scripts\aws\invoke-ec2-postgres-backup.ps1
```

S3에는 `.dump`와 같은 이름의 `.dump.sha256`이 함께 생성된다. 두 객체가 모두 있어야 검증·복원을 진행한다.

## 복원 전 검증

기본 동작은 DB를 변경하지 않고 다운로드, SHA-256, `pg_restore --list`만 검사한다.

```powershell
.\scripts\aws\invoke-ec2-postgres-restore.ps1 `
  -S3Key "postgres/eatsafe-YYYYMMDDTHHMMSSZ.dump"
```

## 실제 복원

`-Execute`를 붙이면 현재 DB를 먼저 `postgres/pre-restore/`에 백업한 뒤 앱 컨테이너를 잠시 중지하고 단일 PostgreSQL 트랜잭션으로 교체한다. PowerShell 확인 프롬프트에 승인해야 진행된다.

```powershell
.\scripts\aws\invoke-ec2-postgres-restore.ps1 `
  -S3Key "postgres/eatsafe-YYYYMMDDTHHMMSSZ.dump" `
  -Execute
```

## DB 비밀번호 회전

Secrets Manager에 새 임의 비밀번호를 저장하고 PostgreSQL 역할과 앱 컨테이너를 함께 교체한다. 실패하면 이전 Secret과 컨테이너 상태로 되돌린다.

```powershell
.\scripts\aws\rotate-ec2-postgres-password.ps1
```

## 운영 경계

- 이 절차는 현재 EC2 데모 스택을 위한 단일 인스턴스 복구 경로다.
- EC2 루트 EBS는 인스턴스 종료 시 삭제되므로 S3 백업이 없으면 복구할 수 없다.
- 새 EC2를 자동 생성하고 최신 백업까지 자동 복원하는 전체 재해복구는 아직 구현하지 않았다.
- 장기 운영에서는 RDS, PITR, Multi-AZ와 실제 RTO/RPO 측정이 필요하다.
