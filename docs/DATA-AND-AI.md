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

## 모델

### 공개 KoBERT 감정 분류 (합성 데모)

[jeongyoonhuh/kobert-emotion-6class](https://huggingface.co/jeongyoonhuh/kobert-emotion-6class)의 고정 리비전 `5b9f63e19feacf1ba60944ee3e130667483a1e84`을 사용합니다. 모델 카드에 따르면 monologg/kobert를 AI Hub 공감형 대화 데이터로 파인튜닝한 6분류 모델입니다. 가중치는 safetensors로 로컬에서만 읽습니다. 모델 및 토크나이저 다운로드와 합성 예시 검증은 README 참조. 기본 비활성이고, Spring 공개 경로는 demo 프로필에만 존재합니다.

기쁨, 슬픔, 분노, 불안, 당황, 상처 중 텍스트가 나타내는 감정 후보를 분류합니다. 중립 클래스가 없어 중립적인 글도 강제로 분류될 수 있습니다. 256토큰을 넘거나 최대 softmax 점수가 0.70 미만인 경우 분류를 유보합니다. 이 기준은 합성 데모 편의용이며 검증된 안전/임상 기준이 아닙니다. 모델 점수는 해당 감정에 대한 실제 학생의 상태나 위험 확률이 아닙니다. 학생의 본인 작성 글·댓글만 별도 동의 후 일회성으로 확인하고 결과를 저장하지 않습니다. 학생 실서비스 적용·라이선스/데이터 이용조건·연령 적합성·정확도 검증은 별도입니다.

### 기존 위기 문맥 분류 (별도 승인 헤드)

`pip install -r requirements-models.txt`는 실제 모델 검증 환경에서만 수행합니다. 공급처의 버전/커밋을 감사한 뒤 잠그고 모델 산출물 체크섬을 기록하세요. 본 배포에는 학습 자료나 모델 가중치가 없습니다. 공식 KoBERT 토크나이저와 동일 모델을 기반으로 한, 승인된 `model.safetensors` 및 설정 파일 폴더에 `labels.json`을 놓고 `KOBERT_APPROVED_HEAD`로 지정합니다.

```json
{"base":"skt/kobert-base-v1","modelVersion":"approved-release-id","minConfidence":0.9,"labels":[{"speaker":"SELF","time":"NOW","cue":"DISTRESS"},{"speaker":"UNCLEAR","time":"UNCLEAR","cue":"NONE"}]}
```

이 레이블 행과 수치는 형식 설명용입니다. 구현은 실제 분류 헤드의 레이블 순서와 일치해야 합니다. 출처/작성자/파생을 그룹 단위로 나눠 누출 없이 평가하고, 불확실한 예시와 부정·인용·타인·과거를 별도 검증하세요. 검토한 운영 결과가 없으면 활성화하지 마세요.

KoBERT 학습 도구 `ai/train_kobert.py`는 승인된 JSONL만 받도록 명시적 실행 플래그(`APPROVED_TRAINING_DATA=1`)를 요구합니다. `text,speaker,time,cue,sourceGroup,authorGroup,derivationGroup` 필드를 사용하고, 원문과 그룹 키를 섞지 않고 별도 검증/홀드아웃 지표를 내보냅니다. 그룹에는 학생 식별자가 아닌 검증용 비식별 코드만 사용하세요.

CLIP RN50 실제 추론은 `CLIP_ENABLED=1`, 검토한 `CLIP_T`,`CLIP_M`,`CLIP_POLICY_VERSION` 설정이 필요합니다. 공식 CLIP 설치 및 가중치 다운로드를 요구합니다. 별도로 Spring 설정 `app.drawing-scoring`을 활성화하지 않으면 결과를 개인 제안 점수에 사용하지 않습니다(기본 OFF). CLIP 장면 판단은 실제 감정에 대한 확정 진단이 아닙니다.

생성형 대화 연결에는 `CONVERSATION_MODE=approved-provider`, `PROVIDER_REVIEWED=1`, HTTPS `APPROVED_CONVERSATION_URL`과 서비스 비밀이 필요합니다. 해당 HTTPS 서버는 `system`, `mode`, `messages` JSON을 받아 `REPLY` / `SUMMARY` / `SAFETY_HANDOFF` JSON을 반환해야 합니다. 학생에게 적합한 제공자를 학교가 직접 승인하고 Spring의 `AI_PROVIDER_NOTICE`에 처리 고지를 설정한 뒤 연결하세요. 학생의 별도 동의가 없으면 외부 제공자를 호출하지 않습니다. 고지 값이 바뀌면 같은 동의를 재사용하지 않습니다. 기본값은 연결하지 않음입니다. Gemini는 성인 평가 전용입니다(`SYNTHETIC_ADULT_EVAL=1`, `GEMINI_API_KEY`, `python eval_gemini_synthetic.py`). 외부 호출은 테스트 데이터로도 자동 실행되지 않습니다.
