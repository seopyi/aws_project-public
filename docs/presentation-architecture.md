# 먹어도돼 발표용 설계

## 1. 서비스 한 문장

외국인 관광객이 SNS나 현장에서 발견한 한국 음식을 이해하고 주문하도록 돕고, 개인의 알레르기·비건·종교 조건은 근거 상태와 직원용 질문으로 보조하는 K-food Dining Companion.

## 2. 전체 시스템 구조

아래 그림은 **현재 서울 리전에 실제 배포한 MVP 구조**다. ALB·ECS·RDS는 트래픽과 가용성 요구가 확인된 뒤 분리하는 확장 단계다.

```mermaid
flowchart LR
    U[외국인 관광객\n모바일 웹] --> CF[Amazon CloudFront]
    CF -->|오리진 비밀 헤더| NG[Nginx\n오리진 락·Rate limit]
    subgraph EC2[EC2 t3.small · 서울 리전]
        NG --> APP[Next.js 16 Docker]
        APP --> PG[(PostgreSQL 16 Docker\n암호화 GP3)]
    end
    U <-->|사용자가 고른 여행 기간만큼 기기 내 보관| LP[익명 개인 조건\nLocalStorage]

    APP --> BEDROCK[Amazon Bedrock\n메뉴 구조화·K-food 설명]
    APP --> POLLY[Amazon Polly\n접근성 음성]
    APP --> EXT[메뉴젠·식약처·WHO/IUIS\n카카오 Local·CLOVA OCR]
    SECRET[Secrets Manager\nDB 계정·외부 API 키] --> APP
    PG -->|매일 pg_dump| S3[(Amazon S3\nDB 백업 14일)]
    APP --> CW[CloudWatch\n로그·EC2 상태·CPU 알람]
    SSM[AWS Systems Manager\n배포·패치 스캔] --> APP
```

### 발표 핵심

- AI는 메뉴 인식과 문화 설명을 담당한다.
- 안전 관련 결론은 규칙 엔진과 검증 상태가 담당한다.
- 실제 식당 데이터가 없으면 안전으로 올리지 않고 직원 질문으로 전환한다.
- 현재 구현과 운영 확장 구조를 구분해 과장하지 않는다.

### AWS 서비스를 쓰는 이유

| AWS 서비스 | 담당 역할 | 이 프로젝트에서 필요한 이유 |
| --- | --- | --- |
| CloudFront | 기본 HTTPS·전 세계 전달·오리진 헤더 | 별도 도메인 없이 HTTPS로 시연하고 EC2 직접 접근을 차단 |
| EC2 + EBS | Next.js·Nginx·PostgreSQL 실행 | 초기 트래픽에서 ALB·Fargate·RDS 고정비 없이 Docker 앱 검증 |
| S3 | PostgreSQL dump 백업 | 14일 Lifecycle과 최신 백업 복원 경로 확보 |
| Bedrock | VLM 메뉴 인식·문화 설명 | 메뉴판 구조화와 K-food 설명 생성 |
| Polly | 메뉴 음성 안내 | 시각 접근성과 외국어 발음 보조 |
| CloudWatch | 로그·상태·CPU 관측 | 단일 서버 장애와 과부하를 빠르게 발견 |
| Secrets Manager | 키·민감 데이터 보호 | 카카오·공공데이터 키를 코드와 분리하고 AWS 관리형 키로 암호화 |
| Systems Manager | 무SSH 배포·패치 준수 스캔 | 키 페어와 22번 포트 없이 서버 운영 |

현재 CDK의 `EatSafeMvpStack`은 CloudFront, EC2/EIP/EBS, S3 백업, Secrets Manager, Bedrock Guardrail, CloudWatch와 SSM을 생성한다. 앱의 실제 저장 경로는 EC2의 Next.js Docker → 로컬 PostgreSQL Docker이며 공식 메뉴 800개·번역 4,000개·레시피 537개·재료 5,933개를 적재했다. 공개 헬스, 외부 연동, EC2 직접 요청 403, SSM 배포와 실제 S3 dump까지 계정에서 검증했다. ALB·ECS·RDS·SQS Worker는 병목이 측정된 뒤 도입하는 확장 구조다.

## 3. ERD

```mermaid
erDiagram
    RESTAURANT ||--o{ MENU : provides
    MENU ||--o{ MENU_OBSERVATION : has_versions
    MENU_OBSERVATION ||--o| CULTURE_GUIDE : explains
    MENU_OBSERVATION ||--o{ MENU_INGREDIENT : contains_or_may_contain
    INGREDIENT ||--o{ MENU_INGREDIENT : referenced_by
    INGREDIENT ||--o{ INGREDIENT_ALLERGEN : maps_to
    ALLERGEN ||--o{ INGREDIENT_ALLERGEN : classified_as

    KFOOD_OFFICIAL_MENU ||--|{ KFOOD_TRANSLATION : translated_as
    KFOOD_OFFICIAL_MENU o|--o{ STANDARD_RECIPE : exact_name_reference
    STANDARD_RECIPE ||--o{ STANDARD_RECIPE_INGREDIENT : contains
    KFOOD_OFFICIAL_MENU o|--o{ MENU : labels_when_exact

    ANONYMOUS_PROFILE ||--o{ PROFILE_ALLERGEN : selects
    ALLERGEN ||--o{ PROFILE_ALLERGEN : selected_in
    ANONYMOUS_PROFILE ||--o{ PROFILE_DIET : selects
    DIET_RESTRICTION ||--o{ PROFILE_DIET : selected_in

    MENU_OBSERVATION ||--o{ VERIFICATION_REQUEST : requires
    ANONYMOUS_PROFILE ||--o{ VERIFICATION_REQUEST : creates
    VERIFICATION_REQUEST ||--o| VERIFICATION_ANSWER : receives

    RESTAURANT {
        string restaurant_id PK
        string kakao_place_id UK
        string name
        string address
        string phone
    }

    MENU {
        string menu_id PK
        string restaurant_id FK
        string official_menu_id FK optional
        string name_ko
        string name_en
        string category
    }

    KFOOD_OFFICIAL_MENU {
        string official_menu_id PK
        string category
        string name_ko
        string romanization
        string source_hash
    }

    KFOOD_TRANSLATION {
        string official_menu_id FK
        string locale PK
        string name
        string description
        string source
    }

    STANDARD_RECIPE {
        string recipe_id PK
        string official_menu_id FK optional
        string name_ko
        string summary_ko
        string translation_status
    }

    STANDARD_RECIPE_INGREDIENT {
        string recipe_id FK
        int sequence PK
        string ingredient_name_ko
        string quantity
        string role
    }

    MENU_OBSERVATION {
        string observation_id PK
        string menu_id FK
        int price
        string source_type
        string source_ref
        datetime observed_at
        string verification_status
        datetime verified_at
        datetime expires_at
    }

    CULTURE_GUIDE {
        string guide_id PK
        string observation_id FK
        string taste
        string texture
        string similar_food
        string how_to_eat
        string pairing
        string language
        string knowledge_source
    }

    INGREDIENT {
        string ingredient_id PK
        string name_ko
        string name_en
    }

    MENU_INGREDIENT {
        string observation_id FK
        string ingredient_id FK
        string evidence_level
        string evidence_source
        float confidence
    }

    ALLERGEN {
        string allergen_id PK
        int mfds_code
        string name_ko
        string name_en
        string iuis_reference
    }

    INGREDIENT_ALLERGEN {
        string ingredient_id FK
        string allergen_id FK
        string mapping_source
    }

    ANONYMOUS_PROFILE {
        string profile_id PK
        string language
        datetime created_at
        datetime expires_at
    }

    PROFILE_ALLERGEN {
        string profile_id FK
        string allergen_id FK
    }

    DIET_RESTRICTION {
        string diet_id PK
        string name
    }

    PROFILE_DIET {
        string profile_id FK
        string diet_id FK
    }

    VERIFICATION_REQUEST {
        string request_id PK
        string observation_id FK
        string profile_id FK
        string question_ko
        string question_en
        string status
        datetime created_at
    }

    VERIFICATION_ANSWER {
        string answer_id PK
        string request_id FK
        boolean answer
        string answered_by
        datetime answered_at
    }
```

### ERD에서 강조할 부분

`MENU`와 `MENU_OBSERVATION`을 분리해 같은 메뉴의 가격·재료 변경을 버전으로 보존한다. 핵심 필드는 `source_type`, `observed_at`, `verification_status`, `verified_at`, `expires_at`이며 데이터가 오래되면 자동으로 재확인 상태로 내린다.

`KFOOD_OFFICIAL_MENU`와 `KFOOD_TRANSLATION`은 한식진흥원 800선의 다국어 기준 사전이고, `STANDARD_RECIPE`는 농림수산식품교육문화정보원의 일반 레시피다. 두 데이터는 한국어 메뉴명이 정확히 일치할 때만 연결하며, `STANDARD_RECIPE_INGREDIENT`를 특정 식당의 `MENU_INGREDIENT`로 복사하지 않는다. 따라서 “공식 번역”과 “현재 매장 레시피 확인”이 ERD에서도 분리된다.

ERD는 장기 논리 모델이다. 현재 PostgreSQL 구현은 `official_menus`→`menu_translations`, `recipes`→`recipe_ingredients`, `menus`→`questions`, 그리고 독립적인 `place_reports`, `dish_knowledge`, `scan_observations` 테이블로 구성한다. 문화 가이드처럼 형태가 복잡한 값은 JSONB로 보존하고, 검색·관계·만료에 필요한 값은 일반 컬럼·FK·CHECK·UNIQUE 제약으로 둔다.

## 4. 데이터 근거 수준과 판정 가능 범위

근거 수준은 정확도 점수가 아니라 **무엇을 말할 수 있는지**를 제한하는 정책이다. 공식이지만 지점 판매 여부는 모르는 자료와, 실제 지점에서 확인했지만 이후 변경 가능성이 있는 자료를 하나의 숫자로 합치지 않는다.

| 근거 수준 | 충돌 비교 | 비충돌 후보 | 현재 지점 판매 주장 | 표현 |
| --- | ---: | ---: | ---: | --- |
| `restaurant-verified` | 가능 | 가능 | 가능 | 매장 확인 |
| `official-brand` | 가능 | 촬영 메뉴와 연결됐을 때 가능 | 불가 | 브랜드 공식 공개표 |
| `brand-reference-unverified` | 참고 경고만 | 불가 | 불가 | 출처 미검증 브랜드 참고 |
| `public-menu-only` | 불가 | 불가 | 불가 | 공공 메뉴명·번역 참고 |
| `generic-dish-reference` | 불가 | 불가 | 불가 | 성분 미확인·일반 지식은 설명에만 사용 |
| `category-only` | 입장 전 확인 항목만 | 불가 | 불가 | 카카오 음식 종류 |
| `unknown` | 불가 | 불가 | 불가 | 근거 부족 |

모든 수준은 레시피 변경과 교차접촉 때문에 주문 전 직원 확인을 유지한다. 여행자 현장 답변은 다음 방문자의 참고 이력일 뿐 `restaurant-verified`로 승격하지 않는다.

```mermaid
flowchart TD
    INPUT[메뉴·식당 입력] --> LEVEL{근거 수준}
    LEVEL -->|매장 확인| CANDIDATE[비충돌 후보 가능]
    LEVEL -->|공식 브랜드 + 촬영 메뉴| CANDIDATE
    LEVEL -->|브랜드 참고| WARN[알려진 충돌 참고 경고만]
    LEVEL -->|일반 음식·공공 메뉴·카테고리·없음| QUESTION[성분 미확인·직원 확인 질문으로 전환]
    CANDIDATE --> STAFF[주문 전 변경·교차접촉 재확인]
    WARN --> STAFF
    QUESTION --> STAFF
```

### 현재 구현된 메뉴 변경 이력

`007_menu_source_versions.sql`은 아래 세 테이블을 추가한다.

- `menu_source_sync_runs`: 원천 버전·전체 digest·신규/변경/유지/종료 수
- `menu_source_items`: 메뉴별 현재 digest·payload·최초/최근 확인·종료 시점
- `menu_source_item_changes`: 실행별 메뉴 변경 유형과 이전/현재 digest

프랜차이즈 동기화는 PostgreSQL 트랜잭션과 advisory lock 안에서 실행하며 동일한 원천 버전·digest 재실행은 이력을 중복 생성하지 않는다. 2026-08-24 실제 로컬 DB 첫 적용에서 272개가 신규로 기록됐고, 같은 입력 재실행의 멱등성을 확인했다.

## 5. 사용자 흐름

```mermaid
flowchart LR
    A[SNS에서 K-food 발견] --> B[이미지·링크로 음식 이해]
    B --> C[맛·식감·비슷한 음식·먹는 법]
    C --> D[지도·예약 서비스로 이동]
    D --> E[식당에서 메뉴판 촬영]
    E --> F[개인 알레르기·식이 조건 비교]
    F --> G{근거 상태}
    G -->|확인됨| H[조건상 후보]
    G -->|가능성·정보 없음| I[직원용 한국어 + 여행자 EN·JA·ZH 뜻]
    G -->|명시적 충돌| J[피하는 게 좋아요]
```

## 6. 발표용 40초 기술 설명

“저희는 AI가 안전을 보증하지 않고 메뉴 인식과 K-food 이해를 담당하게 했습니다. 공식 메뉴 800개와 5개 언어 번역, 레시피·재료, 사용자 질문과 현장 답변은 표준 PostgreSQL 스키마로 관리합니다. 현재 AWS MVP는 CloudFront 뒤 단일 EC2에서 Next.js와 PostgreSQL을 Docker로 실행하고, Secrets Manager·SSM·CloudWatch·S3 백업으로 운영합니다. 정보가 불충분하면 안전 판정 대신 직원용 질문으로 전환하는 것이 핵심입니다.”

## 7. 현재 구현과 남은 범위

| 현재 코드 및 검증 범위 | 운영 확장 범위 |
| --- | --- |
| Next.js 모바일 웹·Docker·Bedrock·Polly | 실제 사용자 품질·부하·비용 측정 |
| CDK: CloudFront·EC2/EBS·S3·Secrets·CloudWatch·SSM | ALB·ECS 2+ 태스크로 앱 수평 확장 |
| 표준 SQL migration·실데이터 seed·Secrets 비밀값 주입 | RDS Multi-AZ 전환·복구 훈련·부하 기반 용량 설정 |
| 실제 S3 DB dump·14일 Lifecycle | S3 직접 이미지 업로드·SQS 비동기 Worker |
| GitHub OIDC 역할·main CI/CD·배포 후 health check | GitHub Environment 승인·알람·롤백 운영 정책 |
| 미국·일본·중국 기준 비교가 있는 핵심 6개 음식·알레르기 근거·직원용 한국어와 EN·JA·ZH 뜻 | 더 많은 음식의 문화 설명 전문가 검수 |
| 언어 중립 오류·판정 근거 코드와 4개 언어 문구 사전 | 직원·업주 화면(`/partner`)의 다국어 전환 |
| 표본 메뉴·업주 대기 목록 3초 폴링(고객 자동 재판정 미연결) | 관광지역 데이터 파이프라인·고객 재조회·WebSocket/EventBridge |
| 현재 단일 EC2 시스템·논리 ERD | Step Functions·Lambda·X-Ray와 멀티 AZ 구현 |

기능별 발표 순서와 예상 질문 답변은 [presentation-demo-guide.md](presentation-demo-guide.md)를 사용한다.

실제 계정에서 검증한 범위는 단일 EC2 MVP의 배포·헬스·외부 연동·오리진 차단·S3 dump 생성까지다. 인스턴스/AZ 장애 복구 시간, 일일 백업의 실제 복원 시간, 대규모 부하와 월 비용은 아직 장기 측정값이 아니므로 보장하지 않는다. ALB·ECS·RDS·SQS·Step Functions는 구현 완료가 아니라 측정 기반 확장 목표로 표현한다.
