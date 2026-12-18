# 공공 집계·AI 설정

## CSV

`NARS_SCREENING` (2018~2023, 전국)은 `year,grade_band,screened_count,concern_count`를 씁니다. `grade_band`는 `ELEMENTARY_1`, `ELEMENTARY_4`, `MIDDLE_1`, `HIGH_1` 등 API의 표준 코드를 사용합니다. 분모 0은 `MISSING`입니다.

KOSIS 3종은 공식 표와 대조 후 아래 헤더의 UTF-8 CSV로 정규화하여 올립니다. 학생 식별자나 개인 검사자료를 받지 않습니다.

```csv
orgId,sourceId,metricId,regionCode,populationGroup,year,value,unit,status
101,DT_1B34E11,SUICIDE_RATE,KR,AGE_15_19,2023,,PER_100K,MISSING
117,DT_920023_A011,MENTAL_HEALTH_STAFF,11,ALL_INSTITUTIONS,2023,,PER_100K,SUPPRESSED
```

위 행은 *형식 설명용*으로 서로 다른 표를 한 파일로 올리면 안 됩니다. `AVAILABLE`만 `value`가 있고 실제 0도 `AVAILABLE, value=0`으로 보존됩니다. 지역은 `KR`(전국) 또는 현재 표준 2자리 시·도 코드입니다. 가입 학교의 운영자가 검증한 집계만 업로드하도록 운영 절차로 제한하세요.

| tableId | orgId | metricId | populationGroup | unit |
|---|---|---|---|---|
| DT_1B34E11 | 101 | SUICIDE_RATE | AGE_15_19 | PER_100K |
| DT_920023_A011 | 117 | MENTAL_HEALTH_STAFF | ALL_INSTITUTIONS | PER_100K |
| DT_920023_B025 | 117 | SERVICE_REGISTRANTS | ALL_SEXES / ALL_SEXES:기관코드 | PERSONS |

KOSIS 자동 조회는 `KOSIS_API_KEY`와 표별 `KOSIS_<tableId>_SPEC` 환경 변수가 있어야 활성화됩니다. `_SPEC`은 공식 URL 생성기에서 실제 값과 범위를 대조한 다음 아래 형식으로 입력합니다. 예시의 대문자 이름은 실제 KOSIS 코드가 아닙니다. 연령·성별·사망원인/기관 등 고정 범위는 `fixed`로 검증하세요.

```json
{
  "query":{"itmId":"VERIFIED_ITEM","objL1":"VERIFIED_REGION_SELECTION","objL2":"VERIFIED_POPULATION_SELECTION","startPrdDe":"2021","endPrdDe":"2023"},
  "outputItem":"VERIFIED_ITEM","outputUnit":"VERIFIED_KOSIS_UNIT_NAME",
  "regionField":"C1","regions":{"VERIFIED_NATION_CODE":"KR","VERIFIED_SEOUL_CODE":"11"},
  "fixed":{"C2":"VERIFIED_POPULATION_CODE"}
}
```

등록자 표의 하위 기관별 행은 `institutionField`에 `C1`~`C8` 중 기관 분류 필드를, `institutions`에 `{ "원본기관코드": "정규화기관코드" }`를 추가할 수 있습니다. 기관 계는 `TOTAL`로 지정하며, 지역/기관 필드를 제외한 나머지 응답 분류는 `fixed`에 넣습니다. 학교별 게시본과 개정 이력은 분리됩니다. 중복 또는 검증 오류가 있는 업로드/조회는 마지막 게시본을 유지합니다. 전국 최신 공통연도와 정확히 동일한 지역 자료만 비교합니다.

## AI 연결

그림·문장 분석과 틈새 대화는 [공통 멀티모달 API 설정](API-SETUP.md#그림문장-분석과-틈새-챗봇에-같은-외부-ai-연결)을 사용합니다. 그림은 묘사된 장면만 분석하며 점수는 개인의 위험도를 뜻하지 않습니다. 동의 범위와 누적 점수 규칙은 [분석 가이드](ANALYSIS-SCORING.md)를 참고하세요.
