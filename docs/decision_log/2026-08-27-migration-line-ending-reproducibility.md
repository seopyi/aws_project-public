# EC2 배포의 재현 가능한 마이그레이션과 단일 실행

## Problem

원격 커밋의 깨끗한 Windows 작업 트리에서 만든 새 AWS 이미지가 운영 PostgreSQL의 기존 마이그레이션 체크섬과 일치하지 않아 시작하지 못했다. 무중단 배포 구조 덕분에 이전 컨테이너는 계속 공개 요청을 처리했지만 새 코드 전환은 중단됐다.

같은 배포 조사에서 CloudFormation이 변경된 SSM Association을 자동 실행한 뒤 로컬 배포 스크립트가 다시 수동 실행해 동일 이미지 전환이 겹칠 수 있는 것도 확인했다.

## Evidence

- 운영 DB의 `001_initial_postgresql.sql` 기록값은 `4edb749d...096aa0a`였다.
- 같은 Git blob을 기존 작업 트리에서 읽은 LF 파일의 SHA-256도 `4edb749d...096aa0a`였다.
- `core.autocrlf`가 적용된 깨끗한 Windows worktree의 CRLF 파일은 `dd2c88d7...c94283`이었고 새 컨테이너는 “이미 적용한 migration이 변경되었습니다”로 종료됐다.
- 새 컨테이너가 실패하는 동안 기존 컨테이너는 `healthy` 상태와 기존 프록시 연결을 유지했다.
- 첫 시도에서 같은 Association 버전에 대한 실행 두 개가 14초 간격으로 생성됐다.

## Goal

개발 OS와 Git 전역 설정에 관계없이 Docker 이미지 안의 불변 마이그레이션과 Linux 실행 스크립트가 같은 바이트를 갖게 한다.

## Requirements

- 운영 DB의 저장된 체크섬을 수정하지 않는다.
- 이미 적용한 SQL 파일의 의미나 내용을 변경하지 않는다.
- 새 마이그레이션도 Windows 체크아웃에서 LF를 유지한다.
- EC2에서 직접 실행하는 셸 스크립트도 LF를 유지한다.
- Association 자동 실행과 수동 실행이 중복되지 않아야 한다.

## Alternatives

1. 운영 DB 체크섬을 새 CRLF 값으로 수정: 즉시 통과하지만 불변 마이그레이션 검증을 우회한다.
2. 배포 직전에 줄바꿈을 변환: 동작은 가능하지만 로컬·CI·수동 배포가 서로 다른 절차를 갖는다.
3. 저장소 속성으로 해당 파일의 체크아웃 줄바꿈을 LF로 고정: 모든 체크아웃과 Docker 빌드가 같은 입력을 사용한다.

## Decision

세 번째 안을 선택했다. `.gitattributes`에서 `db/migrations/*.sql`, EC2 배포 자산과 일반 셸 스크립트에 `text eol=lf`를 지정한다. DB 체크섬 데이터와 기존 SQL 내용은 변경하지 않는다.

배포 스크립트는 CDK 실행 전 최신 Association 실행 ID를 기록한다. CDK가 새 실행을 만들었으면 그 실행만 기다리고, 인프라 변경이 없어 자동 실행이 없을 때만 `start-associations-once`를 호출한다.

## Trade-offs

- Windows 편집기에서도 지정 파일은 LF로 보인다.
- 현재 패턴은 배포에 직접 영향을 주는 SQL과 셸 스크립트만 고정한다. 모든 텍스트 파일을 일괄 정규화하지 않아 불필요한 대규모 diff를 피한다.
- 배포 스크립트가 이전 실행을 한 번 더 조회하지만 비용과 지연은 무시 가능한 수준이며 별도 측정하지 않았다.

## User Contribution

사용자는 리팩터링 결과를 실제 AWS에 다시 배포하고 실제 동작까지 확인하라는 완료 조건을 명확히 했다.

## AI Assistance

Codex가 깨끗한 원격 커밋 worktree에서 배포를 재현하고, SSM 실행 결과·컨테이너 로그·운영 DB 체크섬·로컬 파일 해시를 대조해 줄바꿈 차이를 원인으로 확인했다.

## Implementation

- 줄바꿈 규칙: [../../.gitattributes](../../.gitattributes)
- 체크섬 검증 실행기: [../../scripts/db/migrate-postgres.mjs](../../scripts/db/migrate-postgres.mjs)
- 무중단 EC2 전환 스크립트: [../../infra/assets/ec2/deploy.sh](../../infra/assets/ec2/deploy.sh)
- 단일 Association 실행 조율: [../../scripts/deploy-aws-mvp.ps1](../../scripts/deploy-aws-mvp.ps1)

## Verification

- Pending: 새 `.gitattributes`를 적용한 깨끗한 Windows worktree에서 SQL SHA-256이 운영 DB 값과 일치하는지 확인한다.
- Pending: 새 이미지를 재배포해 012 마이그레이션 적용, 공개 상태 API와 실제 메뉴 분석을 확인한다.

## Result

Pending. 배포 재시도와 실제 동작 검증 뒤 갱신한다.

## Failed Attempts and Changes

- 최초 배포 실행은 구형 Windows PowerShell이 UTF-8 한글 스크립트를 잘못 해석해 AWS 변경 전에 중단됐다. PowerShell 7로 다시 실행했다.
- 첫 새 컨테이너는 CRLF로 달라진 `001` 체크섬 때문에 시작하지 못했다. DB 체크섬을 덮어쓰는 대신 체크아웃 입력을 고정하기로 했다.
- 첫 배포 자동화는 CloudFormation 자동 실행과 수동 실행을 연속으로 만들었다. 배포 전후 실행 ID 비교로 한 실행만 기다리도록 변경했다.
- 원격 체크섬을 읽는 첫 진단 명령은 셸 인용 오류로 실패했고 읽기 전용 쿼리를 수정해 재실행했다.

## Remaining Risks

- Git 속성을 무시하고 파일을 별도로 복사하거나 변환하는 비표준 빌드는 같은 문제가 생길 수 있다.
- 배포 성공 전까지 새 이미지의 운영 전환은 Pending이다.

## Retrospective

마이그레이션 체크섬은 SQL의 논리적 내용뿐 아니라 바이트 표현에도 의존한다. 불변성을 검사하려면 생성·체크아웃·빌드 전 구간의 줄바꿈도 저장소 계약으로 관리해야 한다.
