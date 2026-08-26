# 2026-08-26 — 초기 AWS 런타임을 단일 EC2 MVP로 전환

## 상태

Accepted · 서울 리전 실제 배포 및 검증 완료

## 결정

초기 발표·MVP 런타임은 `CloudFront → EC2 t3.small → Nginx → Next.js Docker + PostgreSQL 16 Docker`로 운영한다. ALB, ECS/Fargate, RDS, WAF와 NAT Gateway는 현재 배포에서 제거하고 확장 목표로 남긴다.

## 이유

- 현재 서비스는 트래픽과 가용성 요구가 검증되지 않았다. ALB·Fargate·RDS를 모두 상시 운영하면 사용량과 무관한 고정비가 먼저 발생한다.
- 앱은 이미 Docker이고 DB는 표준 PostgreSQL migration을 사용하므로, 이후 ECS와 RDS로 분리할 때 애플리케이션 구조를 다시 만들 필요가 없다.
- 발표에서는 “확장 가능하므로 미리 큰 구조를 선택했다”보다 “현재 요구에 맞는 비용·운영 복잡도를 선택하고 측정 기반 전환 조건을 정했다”가 더 방어 가능하다.

## 구현한 운영 보완

- CloudFront 기본 HTTPS와 HTTP/2·3
- CloudFront 전용 64자리 오리진 헤더 + Nginx 검증, EC2 직접 요청 403
- Nginx IP 기준 요청률 제한
- 포트 80만 공개, SSH(22)·PostgreSQL(5432) 미공개
- SSM 기반 배포·운영, IMDSv2 필수, 암호화된 30GB GP3
- 앱 새 컨테이너 헬스체크 후 프록시 전환
- Secrets Manager의 DB 계정·외부 API 키
- CloudWatch 컨테이너 로그, EC2 상태/CPU 알람, 주간 패치 준수 스캔
- 일일 `pg_dump` S3 백업, 14일 Lifecycle, 빈 DB의 최신 백업 자동 복원

## 실제 검증 결과

- 공개 홈페이지와 `/api/health` 200
- PostgreSQL 16.15 연결 및 메뉴 800개, 번역 4,000개, 레시피 537개, 재료 5,933개 적재
- 메뉴젠·식약처·WHO/IUIS 등 통합 헬스 정상
- EC2 IP 직접 요청 403
- 앱·PostgreSQL·Nginx 컨테이너 정상
- SSM 배포 Association 성공
- 실제 `pg_dump` 파일 S3 업로드 성공

## 비용 트레이드오프

초기 상시 비용은 t3.small, 30GB GP3와 공인 IPv4가 중심이다. 소량의 Secrets Manager, CloudWatch, S3와 CloudFront를 더해 월 약 27~32달러를 예상한다. 환율·부가세와 Bedrock/Polly/전송 사용량에 따라 달라진다.

비용 절감의 대가는 단일 장애점이다. EC2 또는 AZ 장애 시 앱과 DB가 함께 중단될 수 있으며 자동 수평 확장이 없다. 이 위험은 MVP에서 수용하고 S3 백업과 재배포 자동화로 복구 경로를 확보한다.

## 확장 전환 조건

다음이 관측되면 필요한 부분만 분리한다.

1. CPU·메모리 포화 또는 동시 요청 증가 → 앱을 ALB + ECS로 이동
2. DB 연결·I/O 병목 또는 데이터 가용성 요구 → PostgreSQL을 RDS Multi-AZ로 이동
3. 분석 대기시간과 외부 API 실패 증가 → S3 직접 업로드와 SQS Worker 분리
4. 공개 남용이 Nginx 제한으로 부족 → CloudFront WAF 도입

기존 `EatSafeApplicationStack` 코드는 이 확장 목표의 참고 구현으로 유지하지만, 계정에 배포되어 있던 Fargate/ALB/RDS/WAF 스택은 새 MVP 검증 뒤 제거했다. RDS 최종 스냅샷은 복구용으로 보존한다.
