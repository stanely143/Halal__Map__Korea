# 🌙 할랄 지도 (Halal Map Korea)

대한민국 17개 시·도 전역의 할랄 인증·자가인증·무슬림 친화 식당, 카페·디저트, 기념품샵, 할랄 마트 및 국내 온라인 주문 사이트를 한눈에 탐색할 수 있는 Streamlit 기반 인터랙티브 웹 지도 애플리케이션입니다.

## ✨ 주요 기능
- **전국 17개 시·도 할랄 매장 지도 (`79곳`)**: KMF 인증, 자체 할랄, 무슬림 친화 식당, 할랄 마트, 커피·디저트 카페, 기념품샵 지원
- **12개 언어 다국어(i18n) & 국적 비율 순위**: 한국어, 우즈베크어, 인도네시아어, 러시아어, 카자흐어, 벵골어, 우르두어(RTL), 말레이어, 아랍어(RTL), 튀르키예어, 키르기스어, 영어 지원
- **실시간 검색 · 오타 자동 수정 · 온라인 주문 추천**: `양고기`, `케밥`, `샤슬릭`, `인도` 등 빠른 검색 및 국내 검증 온라인 할랄 쇼핑몰(`🛒 온라인 주문` 탭) 바로 연결
- **지역별 랜드마크 (`25곳`) & 켜기/끄기 토글**: 지도 확대 시 각 지역 대표 랜드마크 실제 위치 표시 및 `🏛️ 랜드마크 켜짐/꺼짐` 전환
- **인터랙티브 사용 가이드**: `할랄 음식 찾기 예시` 단계별 스포트라이트 튜토리얼 및 `3 : 7` 기본 분할 화면(드래그 조절 지원)
- **Streamlit Community Cloud 즉시 배포**: `app.py`와 `requirements.txt`만으로 바로 배포 가능(단독 내장 리소스 fallback 포함)

## 🚀 실행 및 배포 방법

### 1) 로컬에서 Streamlit 실행
```bash
pip install -r requirements.txt
streamlit run app.py
```

### 2) Streamlit Community Cloud 배포
1. 이 폴더를 GitHub 저장소에 업로드합니다.
2. [share.streamlit.io](https://share.streamlit.io/)에서 **New app**을 선택합니다.
3. 저장소(Repository), 브랜치(`main`), **Main file path: `app.py`**를 지정하고 **Deploy!**를 클릭합니다.

## 📁 프로젝트 구조
- `app.py` — Streamlit Community Cloud 실행 엔트리포인트(단독 실행 fallback 내장)
- `requirements.txt` — Streamlit Cloud 의존성 명세 (`streamlit>=1.32.0`)
- `.streamlit/config.toml` — 라이트 테마 및 Streamlit 기본 설정
- `index.html`, `styles.css` — 메인 UI 레이아웃 및 스타일
- `data.js` — 전국 할랄 매장, 지역 좌표, 랜드마크 SVG, 온라인 쇼핑몰 데이터
- `search.js` — 검색·오타 자동 수정·다국어 키워드 매칭 엔진
- `i18n.js` — 12개 언어 번역 사전
- `app.js` — MapLibre GL 지도, 필터, 랜드마크 토글, 온라인 주문 추천 및 투어 컨트롤러
