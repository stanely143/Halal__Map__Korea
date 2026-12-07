// Intelligent Multilingual Search, Hangul Jamo Fuzzy Typo Auto-Correction,
// Unrecognizable-Input Detection, and Anti-Discrimination Guard

(function () {
  const CHOSEONG = [
    'ㄱ', 'ㄲ', 'ㄴ', 'ㄷ', 'ㄸ', 'ㄹ', 'ㅁ', 'ㅂ', 'ㅃ',
    'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅉ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'
  ];
  const JUNGSEONG = [
    'ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅘ', 'ㅙ', 'ㅚ',
    'ㅛ', 'ㅜ', 'ㅝ', 'ㅞ', 'ㅟ', 'ㅠ', 'ㅡ', 'ㅢ', 'ㅣ'
  ];
  const JONGSEONG = [
    '', 'ㄱ', 'ㄲ', 'ㄳ', 'ㄴ', 'ㄵ', 'ㄶ', 'ㄷ', 'ㄹ', 'ㄺ', 'ㄻ', 'ㄼ',
    'ㄽ', 'ㄾ', 'ㄿ', 'ㅀ', 'ㅁ', 'ㅂ', 'ㅄ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ',
    'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'
  ];

  // Decompose Hangul syllables into Jamo sequence for accurate Korean typo matching
  function toJamo(str) {
    let out = '';
    for (const ch of String(str || '').toLowerCase().trim()) {
      const code = ch.charCodeAt(0);
      if (code >= 0xac00 && code <= 0xd7a3) {
        const offset = code - 0xac00;
        const cho = Math.floor(offset / (21 * 28));
        const jung = Math.floor((offset % (21 * 28)) / 28);
        const jong = offset % 28;
        out += CHOSEONG[cho] + JUNGSEONG[jung] + JONGSEONG[jong];
      } else if (ch !== ' ') {
        out += ch;
      }
    }
    return out;
  }

  // Optimal String Alignment (Damerau-Levenshtein) distance
  function editDistance(a, b) {
    const n = a.length;
    const m = b.length;
    if (n === 0) return m;
    if (m === 0) return n;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = 0; i <= n; i++) dp[i][0] = i;
    for (let j = 0; j <= m; j++) dp[0][j] = j;

    for (let i = 1; i <= n; i++) {
      for (let j = 1; j <= m; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + cost
        );
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
          dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1);
        }
      }
    }
    return dp[n][m];
  }

  function jamoSimilarity(rawA, rawB) {
    const a = toJamo(rawA);
    const b = toJamo(rawB);
    if (!a || !b) return 0;
    if (a === b) return 1;
    const dist = editDistance(a, b);
    return 1 - dist / Math.max(a.length, b.length);
  }

  // Respectful content policy filter (Scope limitation: no religious discrimination)
  const BLOCKED_TERMS = [
    '이슬람혐오', '무슬림혐오', '테러리스트', '개슬람', '이슬람꺼져',
    'islamophob', 'muslim hate', 'terrorist religion', 'anti-muslim', 'anti muslim'
  ];

  function isDiscriminatoryQuery(query) {
    const q = String(query || '').toLowerCase().replace(/\s+/g, '');
    if (!q) return false;
    return BLOCKED_TERMS.some((term) => q.includes(term.replace(/\s+/g, '')));
  }

  // Multilingual food/store canonical mapping
  const CANONICAL_ALIASES = {
    'lamb': '양고기',
    'mutton': '양고기',
    '머튼': '양고기',
    '양갈비': '양고기',
    "qo'y go'shti": '양고기',
    'qoy goshti': '양고기',
    'қой еті': '양고기',
    'кой эти': '양고기',
    'баранина': '양고기',
    'domba': '양고기',
    'kambing': '양고기',
    'kuzu': '양고기',
    'لحم ضأن': '양고기',
    'ضأن': '양고기',
    'kebab': '케밥',
    'kabob': '케밥',
    'kebap': '케밥',
    'kabab': '케밥',
    'кебаб': '케밥',
    'кабоб': '케밥',
    'كباب': '케밥',
    'biryani': '비리야니',
    'briyani': '비리야니',
    'beryani': '비리야니',
    '비리아니': '비리야니',
    'برياني': '비리야니',
    'curry': '커리',
    '카레': '커리',
    'nasi goreng': '나시고렝',
    'nasigoreng': '나시고렝',
    'plov': '플로브',
    'palov': '플로브',
    'osh': '플로브',
    'плов': '플로브',
    'палау': '플로브',
    'shashlik': '샤슬릭',
    'шашлык': '샤슬릭',
    'ramen': '라면',
    'ramyun': '라면',
    'indomie': '인도미',
    'tteokbokki': '떡볶이',
    'bulgogi': '불고기',
    'bibimbap': '비빔밥',
    'chicken': '치킨',
    'mart': '마트',
    'halal mart': '할랄 마트',
    'eid': '이드',
    'kervan': '케르반',
    'samarkand': '사마르칸트',
    'warkop': '워캅',
    'baghdad': '바그다드',
    'chayhana': '차이하나',
    'punjab': '펀자브',
    'al-waha': '알와하',
    'alwaha': '알와하',
    'halal guys': '할랄가이즈',
    'asalam': '아살람',
    'rajmahal': '라즈마할',
    'bihani': '비하니',
    'korean food': '할랄 한식',
    'dates': '대추야자',
    'coffee': '커피',
    'cafe': '카페',
    'dessert': '디저트',
    'baklava': '바클라바',
    'kaymak': '카이막',
    'kunafa': '쿠나파',
    'kahve': '커피',
    'qahwa': '커피',
    'кофе': '커피',
    'قهوة': '커피',
    'kofe': '커피',
    'kopi': '커피',
    'souvenir': '기념품',
    'souvenirs': '기념품',
    'gift': '기념품',
    'gifts': '기념품',
    'seaweed': '김',
    'ginseng': '홍삼',
    'oleh-oleh': '기념품',
    'sovga': '기념품',
    'сувениры': '기념품',
    'هدايا': '기념품'
  };

  // Canonical dictionary built from places + common halal foods
  function buildDictionary(places) {
    const dict = new Set([
      '양고기', '케밥', '비리야니', '커리', '나시고렝', '플로브', '샤슬릭',
      '할랄 한식', '불고기', '비빔밥', '닭갈비', '떡볶이', '치킨', '라면', '인도미',
      '할랄 마트', '마트', '대추야자', '커피', '카페', '디저트', '바클라바', '카이막', '쿠나파',
      '기념품', '선물', '김', '홍삼', '유자차', '한과', '아몬드',
      '알페도', '케르반 베이커리', '모센즈스위트', '아그라', '에베레스트', '봄베이브로이',
      '아라베스크', '샬리마', '난앤커리', '라샤', '알리바바', '인드라', '커리월드',
      '이드', '케르반', '할랄가이즈', '두바이', '캄풍쿠',
      '사마르칸트', '워캅', '비하니', '알와하', '펀자브', '뉴살라딘', '아살람', '라즈마할',
      '바그다드', '포린푸드마트', '동문', '이태원', '안산', '부산', '대구', '제주', '울산', '대전', '세종', '청주', '천안', '목포',
      'lamb', 'kebab', 'biryani', 'curry', 'nasi goreng', 'plov', 'ramen', 'coffee', 'cafe', 'dessert', 'souvenir', 'gift'
    ]);

    for (const p of places) {
      for (const f of p.foods) dict.add(f);
      for (const k of p.keywords) dict.add(k);
    }
    return Array.from(dict);
  }

  const KNOWN_FOOD_STEMS = [
    '할랄', '한우', '고기', '소고기', '닭', '오리', '생선', '해물', '새우', '피자', '버거',
    '치즈', '우유', '낙타', '빵', '케이크', '과자', '스낵', '초밥', '스시', '파스타', '면',
    '국수', '만두', '김치', '소스', '향신료', '커피', '차', '음료', '주스', '아이스크림',
    '소시지', '스테이크', '샐러드', '두부', '비건', '채식', '과일', '쌀', '밥', '죽',
    'halal', 'beef', 'steak', 'pizza', 'burger', 'cheese', 'milk', 'camel', 'bread',
    'snack', 'sushi', 'pasta', 'noodle', 'sauce', 'spice', 'coffee', 'tea', 'juice',
    'vegan', 'fish', 'seafood', 'sausage', 'chocolate', 'candy', 'oil', 'rice'
  ];

  const DISTINCT_UNMAPPED_FOODS = [
    '한우', '피자', '버거', '치즈', '우유', '낙타', '초밥', '스시', '파스타',
    '소시지', '스테이크', '샐러드', '두부', '아이스크림', '케이크', '과자', '스낵',
    '커피', '주스', '곱창', '족발', '돈까스', '짜장면', '짬뽕',
    'pizza', 'burger', 'cheese', 'milk', 'camel', 'sushi', 'pasta', 'sausage', 'chocolate'
  ];

  // Check if query looks like recognizable Korean/English text rather than random keyboard mash
  function isLikelyGibberish(raw) {
    const s = raw.trim();
    if (!s) return false;
    // Pure standalone consonants/vowels mash (e.g., ㅁㄴㅇㄹ, ㅋㅌㅊㅍ)
    if (/^[ㄱ-ㅎㅏ-ㅣ\s]+$/.test(s)) return true;
    // Repeating same char 4+ times (e.g., aaaaa, ㅋㅋㅋㅋㅋ, 가가가가가)
    if (/(.)\1{3,}/.test(s)) return true;
    // Long ASCII string with zero vowels and no match (e.g., qwrtypsdfg, xzcvbnm)
    if (/^[a-zA-Z]{4,}$/.test(s) && !/[aeiouy]/i.test(s)) return true;
    // Random symbols/digits/punctuation only (Unicode-safe: does NOT match Hangul/Arabic/Cyrillic/Bengali letters)
    if (/^[\d\s\p{P}\p{S}_]+$/u.test(s)) return true;
    return false;
  }

  function hasFoodStem(raw) {
    const lower = raw.toLowerCase();
    return KNOWN_FOOD_STEMS.some((stem) => lower.includes(stem));
  }

  function hasDistinctUnmappedFood(raw) {
    const lower = raw.toLowerCase();
    return DISTINCT_UNMAPPED_FOODS.some((term) => lower.includes(term));
  }

  // Direct match check against places dataset
  function directMatchPlaces(places, term) {
    const q = term.toLowerCase().trim();
    if (!q) return places;
    const canonical = CANONICAL_ALIASES[q] || q;

    return places.filter((p) => {
      const haystack = [
        p.name,
        p.regionLabel,
        p.cuisine,
        p.address,
        ...p.foods,
        ...p.keywords
      ]
        .join(' ')
        .toLowerCase();

      return haystack.includes(q) || haystack.includes(canonical.toLowerCase());
    });
  }

  // Public search analyzer
  window.analyzeHalalSearch = function analyzeHalalSearch(rawQuery, places) {
    const trimmed = String(rawQuery || '').trim();
    if (!trimmed) {
      return {
        status: 'empty',
        effectiveQuery: '',
        correctedFrom: null,
        matches: places,
        suggestions: []
      };
    }

    if (isDiscriminatoryQuery(trimmed)) {
      return {
        status: 'blocked',
        effectiveQuery: '',
        correctedFrom: null,
        matches: [],
        suggestions: []
      };
    }

    const lower = trimmed.toLowerCase();
    // 1. Check multilingual canonical alias directly
    if (CANONICAL_ALIASES[lower]) {
      const mapped = CANONICAL_ALIASES[lower];
      const mappedMatches = directMatchPlaces(places, mapped);
      return {
        status: mappedMatches.length > 0 ? 'exact' : 'no_results',
        effectiveQuery: mapped,
        correctedFrom: null,
        matches: mappedMatches,
        suggestions: []
      };
    }

    // 2. Direct substring match
    const direct = directMatchPlaces(places, trimmed);
    if (direct.length > 0) {
      return {
        status: 'exact',
        effectiveQuery: trimmed,
        correctedFrom: null,
        matches: direct,
        suggestions: []
      };
    }

    // 3. Fuzzy typo matching (if not pure gibberish)
    const dictionary = buildDictionary(places);
    const scored = dictionary
      .map((candidate) => {
        const sim = jamoSimilarity(trimmed, candidate);
        const rawDist = editDistance(lower, candidate.toLowerCase());
        return { candidate, sim, rawDist };
      })
      .sort((a, b) => b.sim - a.sim);

    const best = scored[0];
    const topSuggestions = scored.slice(0, 3).filter((s) => s.sim >= 0.36).map((s) => s.candidate);

    // Threshold: auto-correct when similarity is reasonably high, not gibberish, and not an explicit distinct unmapped food
    const isGibberish = isLikelyGibberish(trimmed);
    if (!isGibberish && !hasDistinctUnmappedFood(trimmed) && best && (best.sim >= 0.57 || (trimmed.length >= 3 && best.rawDist <= 1))) {
      const resolvedTerm = CANONICAL_ALIASES[best.candidate.toLowerCase()] || best.candidate;
      const fuzzyMatches = directMatchPlaces(places, resolvedTerm);
      if (fuzzyMatches.length > 0) {
        return {
          status: 'corrected',
          effectiveQuery: resolvedTerm,
          correctedFrom: trimmed,
          matches: fuzzyMatches,
          suggestions: topSuggestions
        };
      }
    }

    // 4. Severe typo / gibberish / unrecognizable vs. valid dish not present on map
    // If input is gibberish OR has very low similarity without any recognizable food stem -> ask user to re-enter
    if (isGibberish || (!hasFoodStem(trimmed) && best && best.sim < 0.44)) {
      return {
        status: 'unclear',
        effectiveQuery: trimmed,
        correctedFrom: null,
        matches: [],
        suggestions: topSuggestions.length > 0 ? topSuggestions : ['양고기', '케밥', '비리야니', '할랄 한식']
      };
    }

    // Otherwise: coherent food/product query (e.g., "할랄 한우", "낙타 우유", "할랄 피자") not available on physical map -> trigger online store fallback!
    return {
      status: 'no_results',
      effectiveQuery: trimmed,
      correctedFrom: null,
      matches: [],
      suggestions: topSuggestions
    };
  };
})();
