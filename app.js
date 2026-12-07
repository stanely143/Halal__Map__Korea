(function () {
  // ==================== STATE ====================
  const state = {
    lang: 'ko',
    leftPct: 30, // Default 3:7 ratio
    region: 'all',
    macro: 'all',
    cert: 'all',
    activeTab: 'places', // 'places' | 'stock'
    refCityKey: 'gps',
    refCoords: { ...window.REFERENCE_CITIES.gps },
    rawQuery: '',
    effectiveQuery: '',
    searchStatus: 'empty',
    correctedFrom: null,
    suggestions: [],
    selectedPlaceId: null,
    stockItemFilter: 'all',
    onlineCategory: 'all',
    stockOverrides: loadStockOverrides(),
    lastStockAnalyzedAt: new Date(),
    scenarioActive: false,
    undoOriginalMode: false,
    landmarksEnabled: true
  };

  let map = null;
  let activeMarkers = [];
  let landmarkMarkers = [];
  let refMarker = null;
  let usingSvgFallback = false;

  // ==================== HELPERS ====================
  function t(key, vars = {}) {
    const dict = window.I18N[state.lang] || window.I18N.ko;
    const fallback = state.lang === 'ko' ? window.I18N.ko[key] : (window.I18N.en[key] ?? window.I18N.ko[key]);
    let str = dict[key] ?? fallback ?? key;
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
    return str;
  }

  function escapeHtml(text) {
    return String(text || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function formatDistance(km) {
    if (km < 1) return `${Math.round(km * 1000)}m`;
    return `${km.toFixed(1)}km`;
  }

  function isWithinKorea(lat, lng) {
    return lat >= 32.7 && lat <= 38.85 && lng >= 124.2 && lng <= 131.2;
  }

  function loadStockOverrides() {
    try {
      return JSON.parse(localStorage.getItem('halal_map_stock_overrides') || '{}');
    } catch {
      return {};
    }
  }

  function saveStockOverrides() {
    try {
      localStorage.setItem('halal_map_stock_overrides', JSON.stringify(state.stockOverrides));
    } catch {
      // ignore storage quota errors
    }
  }

  function certBadgeInfo(cert, type = 'restaurant') {
    const typeIcon = type === 'cafe' ? '☕' : type === 'souvenir' ? '🎁' : null;
    switch (cert) {
      case 'kmf':
        return { cls: 'badge-kmf', pinCls: 'pin-kmf', icon: typeIcon || '🌙', label: t('certKmf') };
      case 'self':
        return { cls: 'badge-self', pinCls: 'pin-self', icon: typeIcon || '🍽️', label: t('certSelf') };
      case 'friendly':
        return { cls: 'badge-friendly', pinCls: 'pin-friendly', icon: typeIcon || '🤝', label: t('certFriendly') };
      case 'mart':
        return { cls: 'badge-mart', pinCls: 'pin-mart', icon: '🛒', label: t('certMart') };
      default:
        return { cls: 'badge-self', pinCls: 'pin-self', icon: typeIcon || '🍽️', label: cert };
    }
  }

  // ==================== INIT ====================
  function init() {
    populateLanguageSelector();
    populateRegionControls();
    populateQuickChips();
    populateStockItemFilter();
    bindEvents();
    initSplitResizer();
    initMap();
    applyLanguage(state.lang);
    applySplitRatio(30, false);
    runSearchAndRender();
    renderOnlineStores();
    renderDemographicsModal();
    notifyStreamlitReady();
  }

  function notifyStreamlitReady() {
    if (window.parent && window.parent !== window) {
      try {
        window.parent.postMessage(
          { isStreamlitMessage: true, type: 'streamlit:componentReady', apiVersion: 1 },
          '*'
        );
        const h = Math.max(window.innerHeight || 0, 900);
        window.parent.postMessage(
          { isStreamlitMessage: true, type: 'streamlit:setFrameHeight', height: h },
          '*'
        );
      } catch {
        // ignore if not hosted in Streamlit
      }
    }
  }

  // ==================== LANGUAGE & I18N ====================
  function populateLanguageSelector() {
    const sel = document.getElementById('lang-select');
    sel.innerHTML = window.HALAL_LANGUAGES.map(
      (l) => `<option value="${l.code}">${l.flag} ${escapeHtml(l.name)}</option>`
    ).join('');
    sel.value = state.lang;
  }

  function applyLanguage(langCode) {
    const langMeta = window.HALAL_LANGUAGES.find((l) => l.code === langCode) || window.HALAL_LANGUAGES[0];
    state.lang = langMeta.code;
    document.documentElement.lang = langMeta.code;
    document.documentElement.dir = langMeta.dir;
    document.getElementById('lang-select').value = langMeta.code;

    document.getElementById('app-title').textContent = t('appTitle');
    document.getElementById('app-subtitle').textContent = t('appSubtitle');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      el.textContent = t(key);
    });

    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      el.setAttribute('placeholder', t(key));
    });

    populateRegionControls();
    populateQuickChips();
    populateStockItemFilter();
    renderPlacesAndMap();
    renderStockAnalyzer();
    renderOnlineStores();
    renderSearchFeedback();
    updateLandmarkToggleUI();
    if (!document.getElementById('tour-overlay').classList.contains('hidden')) {
      renderTourStep();
    }
  }

  // ==================== REGIONS & CHIPS ====================
  function populateRegionControls() {
    const sel = document.getElementById('region-select');
    sel.innerHTML = window.KOREA_REGIONS.map((r) => {
      const label = state.lang === 'ko' ? r.name : (r.nameEn || r.name);
      return `<option value="${r.id}">${escapeHtml(label)}</option>`;
    }).join('');
    sel.value = state.region;
    populateMacroPills();
  }

  function populateMacroPills() {
    const container = document.getElementById('region-group-pills');
    const macros = [
      { id: 'all', key: 'macroAll' },
      { id: 'capital', key: 'macroCapital' },
      { id: 'gyeongsang', key: 'macroGyeongsang' },
      { id: 'chungcheong', key: 'macroChungcheong' },
      { id: 'jeolla', key: 'macroJeolla' },
      { id: 'gangwon', key: 'macroGangwon' },
      { id: 'jeju', key: 'macroJeju' }
    ];
    container.innerHTML = macros
      .map(
        (m) =>
          `<button type="button" class="macro-pill ${state.macro === m.id ? 'active' : ''}" data-macro="${m.id}">${escapeHtml(
            t(m.key)
          )}</button>`
      )
      .join('');
  }

  function populateQuickChips() {
    const container = document.getElementById('quick-chips');
    container.innerHTML = window.QUICK_FOOD_CHIPS.map((c) => {
      const text = c.key ? t(c.key) : c.label;
      return `<button type="button" class="quick-chip" data-query="${escapeHtml(c.query)}">${escapeHtml(text)}</button>`;
    }).join('');
  }

  function populateStockItemFilter() {
    const sel = document.getElementById('stock-item-filter');
    const opts = [`<option value="all">${escapeHtml(t('stockAllItems'))}</option>`];
    for (const item of window.CVS_STOCK_CATALOG) {
      opts.push(`<option value="${escapeHtml(item)}">${escapeHtml(item)}</option>`);
    }
    sel.innerHTML = opts.join('');
    sel.value = state.stockItemFilter;
  }

  // ==================== GOOGLE-STYLE HOVER RESIZER (3:7 DEFAULT) ====================
  function applySplitRatio(leftPct, invalidate = true) {
    const clamped = Math.max(15, Math.min(58, leftPct));
    state.leftPct = clamped;
    const rightPct = 100 - clamped;
    document.documentElement.style.setProperty('--left-pct', `${clamped.toFixed(1)}%`);

    const leftRounded = Math.round(clamped);
    const rightRounded = 100 - leftRounded;
    const tooltip = document.getElementById('resizer-tooltip');
    const ratioBadge = document.getElementById('ratio-indicator');
    if (tooltip) tooltip.textContent = `${leftRounded}% : ${rightRounded}%`;
    if (ratioBadge) {
      ratioBadge.textContent = leftRounded === 30 ? '3 : 7' : `${leftRounded}% : ${rightRounded}%`;
    }

    if (invalidate && map && !usingSvgFallback) {
      requestAnimationFrame(() => map.resize());
    }
  }

  function initSplitResizer() {
    const resizer = document.getElementById('split-resizer');
    const workspace = document.getElementById('workspace');
    if (!resizer || !workspace) return;

    let dragging = false;

    resizer.addEventListener('pointerdown', (e) => {
      dragging = true;
      resizer.classList.add('dragging');
      resizer.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    resizer.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const rect = workspace.getBoundingClientRect();
      const isRtl = document.documentElement.dir === 'rtl';
      const offsetX = isRtl ? rect.right - e.clientX : e.clientX - rect.left;
      const pct = (offsetX / rect.width) * 100;
      applySplitRatio(pct, true);
    });

    const stopDrag = (e) => {
      if (!dragging) return;
      dragging = false;
      resizer.classList.remove('dragging');
      if (e.pointerId && resizer.hasPointerCapture(e.pointerId)) {
        resizer.releasePointerCapture(e.pointerId);
      }
      if (map && !usingSvgFallback) map.resize();
    };

    resizer.addEventListener('pointerup', stopDrag);
    resizer.addEventListener('pointercancel', stopDrag);

    // Double-click resets back to default 3:7 ratio
    resizer.addEventListener('dblclick', () => {
      applySplitRatio(30, true);
    });

    // Keyboard accessibility
    resizer.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        applySplitRatio(state.leftPct - 2, true);
      } else if (e.key === 'ArrowRight') {
        applySplitRatio(state.leftPct + 2, true);
      } else if (e.key === 'Home') {
        applySplitRatio(30, true);
      }
    });
  }

  // ==================== MAP ENGINE (MAPLIBRE VECTOR + SVG FALLBACK) ====================
  function initMap() {
    const mapEl = document.getElementById('map');
    const fallbackEl = document.getElementById('svg-map-fallback');

    if (typeof maplibregl === 'undefined') {
      activateSvgFallback();
      return;
    }

    try {
      const viewBounds = [
        [window.MAP_VIEW_BOUNDS.southWest[1], window.MAP_VIEW_BOUNDS.southWest[0]],
        [window.MAP_VIEW_BOUNDS.northEast[1], window.MAP_VIEW_BOUNDS.northEast[0]]
      ];

      const isNullOrigin = window.location.origin === 'null' || window.location.protocol === 'about:';
      const osmRasterStyle = {
        version: 8,
        sources: {
          osm: {
            type: 'raster',
            tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
            tileSize: 256,
            attribution: '&copy; OpenStreetMap contributors'
          }
        },
        layers: [
          {
            id: 'osm-raster-tiles',
            type: 'raster',
            source: 'osm',
            minzoom: 0,
            maxzoom: 19
          }
        ]
      };

      map = new maplibregl.Map({
        container: mapEl,
        style: isNullOrigin ? osmRasterStyle : 'https://tiles.openfreemap.org/styles/liberty',
        center: [window.KOREA_BOUNDS.center[1], window.KOREA_BOUNDS.center[0]],
        zoom: window.KOREA_BOUNDS.defaultZoom - 0.5,
        minZoom: 4.8,
        maxZoom: 18,
        maxBounds: viewBounds,
        attributionControl: false
      });

      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-left');
      map.addControl(new maplibregl.AttributionControl({ compact: true }), 'bottom-right');

      map.on('style.load', () => {
        // Hide ALL default international/provincial border layers so no extra country borders appear
        const style = map.getStyle();
        if (style && Array.isArray(style.layers)) {
          for (const layer of style.layers) {
            if (
              layer['source-layer'] === 'boundary' ||
              /boundary|border|admin/i.test(layer.id)
            ) {
              map.setLayoutProperty(layer.id, 'visibility', 'none');
            }
          }
        }

        // Draw ONLY South Korea-North Korea and China-North Korea borders as gray dashed lines
        if (!map.getSource('custom-korea-borders')) {
          map.addSource('custom-korea-borders', {
            type: 'geojson',
            data: window.CUSTOM_KOREA_BORDERS
          });
        }
        if (!map.getLayer('custom-korea-borders-line')) {
          map.addLayer({
            id: 'custom-korea-borders-line',
            type: 'line',
            source: 'custom-korea-borders',
            layout: {
              'line-cap': 'round',
              'line-join': 'round'
            },
            paint: {
              'line-color': '#6b7280',
              'line-width': 2.2,
              'line-dasharray': [4, 4],
              'line-opacity': 0.9
            }
          });
        }
      });

      let styleFailed = false;
      map.on('error', (ev) => {
        if (!styleFailed && ev && ev.error && /style|Failed to fetch/i.test(String(ev.error.message || ev.error))) {
          styleFailed = true;
          activateSvgFallback();
        }
      });

      updateReferenceMarker();
      initLandmarkMarkers();
      updateLandmarkVisibility();
      map.on('zoom', updateLandmarkVisibility);
      map.on('zoomend', updateLandmarkVisibility);
      renderMapMarkers(getFilteredPlaces());
    } catch {
      activateSvgFallback();
    }

    function activateSvgFallback() {
      usingSvgFallback = true;
      mapEl.classList.add('hidden');
      fallbackEl.classList.remove('hidden');
      renderSvgFallbackMap(getFilteredPlaces());
    }
  }

  function initLandmarkMarkers() {
    if (!map || usingSvgFallback || !Array.isArray(window.REGIONAL_LANDMARKS)) return;
    landmarkMarkers.forEach(({ marker }) => marker.remove());
    landmarkMarkers = [];

    window.REGIONAL_LANDMARKS.forEach((lm) => {
      const wrap = document.createElement('div');
      wrap.className = 'landmark-marker-wrap';

      const card = document.createElement('div');
      card.className = 'landmark-card';
      card.setAttribute('aria-hidden', 'true');
      card.innerHTML = `<div class="landmark-svg">${lm.svg}</div><span class="landmark-caption">${escapeHtml(lm.label)}</span>`;
      wrap.appendChild(card);

      const marker = new maplibregl.Marker({
        element: wrap,
        anchor: 'center',
        offset: [0, 0]
      })
        .setLngLat([lm.lng, lm.lat])
        .addTo(map);

      landmarkMarkers.push({ marker, card, landmark: lm });
    });
  }

  function updateLandmarkToggleUI() {
    const btn = document.getElementById('btn-toggle-landmarks');
    const label = document.getElementById('landmark-toggle-label');
    if (!btn || !label) return;
    btn.classList.toggle('active', state.landmarksEnabled);
    btn.setAttribute('aria-pressed', String(state.landmarksEnabled));
    label.textContent = state.landmarksEnabled ? t('landmarkOn') : t('landmarkOff');
  }

  function updateLandmarkVisibility() {
    if (!map || usingSvgFallback) return;
    const isZoomedIn = map.getZoom() >= 7.5;
    const shouldShow = state.landmarksEnabled && isZoomedIn;
    landmarkMarkers.forEach(({ marker, card }) => {
      marker.getElement().style.display = state.landmarksEnabled ? '' : 'none';
      card.classList.toggle('visible', shouldShow);
    });
  }

  function updateReferenceMarker() {
    if (!map || usingSvgFallback) return;
    if (refMarker) {
      refMarker.remove();
    }
    const { lat, lng, name } = state.refCoords;
    const el = document.createElement('div');
    el.className = 'ref-location-dot';
    el.title = `📍 ${name}`;

    refMarker = new maplibregl.Marker({ element: el, anchor: 'center' })
      .setLngLat([lng, lat])
      .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(`<strong>📍 ${escapeHtml(name)}</strong>`))
      .addTo(map);
  }

  function flyToRegion(regionId) {
    const reg = window.KOREA_REGIONS.find((r) => r.id === regionId) || window.KOREA_REGIONS[0];
    const regLabel = state.lang === 'ko' ? reg.name : (reg.nameEn || reg.name);
    document.getElementById('map-region-badge').textContent =
      reg.id === 'all' ? t('allKoreaBadge') : regLabel;
    if (map && !usingSvgFallback) {
      map.flyTo({
        center: [reg.lng, reg.lat],
        zoom: Math.max(5.4, reg.zoom - 0.8),
        duration: 650
      });
    }
  }

  function renderSvgFallbackMap(placesToPlot = []) {
    const container = document.getElementById('svg-map-fallback');
    if (!container || !usingSvgFallback) return;

    const minLat = 33.0;
    const maxLat = 43.2;
    const minLng = 124.0;
    const maxLng = 131.0;

    const project = (lat, lng) => {
      const x = ((lng - minLng) / (maxLng - minLng)) * 460 + 170;
      const y = ((maxLat - lat) / (maxLat - minLat)) * 640 + 40;
      return { x, y };
    };

    const borderPaths = window.CUSTOM_KOREA_BORDERS.features
      .map((f) => {
        const pts = f.geometry.coordinates.map(([lng, lat]) => {
          const p = project(lat, lng);
          return `${p.x.toFixed(1)},${p.y.toFixed(1)}`;
        });
        return `<polyline points="${pts.join(' ')}" fill="none" stroke="#6b7280" stroke-width="2.5" stroke-dasharray="6,6" />`;
      })
      .join('');

    const pins = placesToPlot
      .map((p) => {
        const { x, y } = project(p.lat, p.lng);
        const color =
          p.cert === 'kmf' ? '#0f766e' : p.cert === 'self' ? '#1d4ed8' : p.cert === 'mart' ? '#7c3aed' : '#d97706';
        return `<g class="svg-pin" data-id="${escapeHtml(p.id)}" style="cursor:pointer">
          <circle cx="${x}" cy="${y}" r="8" fill="${color}" stroke="#fff" stroke-width="2" />
          <title>${escapeHtml(p.name)}</title>
        </g>`;
      })
      .join('');

    container.innerHTML = `
      <svg viewBox="0 0 800 720" width="100%" height="100%" preserveAspectRatio="xMidYMid meet">
        <path d="M295,125 L410,95 L535,110 L560,210 L495,305 L535,435 L540,525 L485,575 L390,590 L330,560 L325,465 L305,365 L270,275 Z"
          fill="#ffffff" stroke="#cbd5e1" stroke-width="2.5" />
        <ellipse cx="320" cy="645" rx="34" ry="15" fill="#ffffff" stroke="#cbd5e1" stroke-width="2.5" />
        ${borderPaths}
        <text x="400" y="34" text-anchor="middle" font-size="13" fill="#0f766e" font-weight="700">대한민국 할랄 지도 (한국-북한 / 중국-북한 회색 점선 국경 표시)</text>
        ${pins}
      </svg>
    `;

    container.querySelectorAll('.svg-pin').forEach((el) => {
      el.addEventListener('click', () => {
        const id = el.getAttribute('data-id');
        const place = window.HALAL_PLACES.find((x) => x.id === id);
        if (place) selectPlace(place);
      });
    });
  }

  // ==================== FILTERING & SEARCH ====================
  function getFilteredPlaces() {
    // 1. Search filter (with typo analysis)
    let list = state.searchResult ? state.searchResult.matches : [...window.HALAL_PLACES];

    // 2. Macro region / specific administrative region filter
    if (state.region !== 'all') {
      list = list.filter((p) => p.region === state.region);
    } else if (state.macro !== 'all') {
      const macroRegionIds = new Set(
        window.KOREA_REGIONS.filter((r) => r.macro === state.macro).map((r) => r.id)
      );
      list = list.filter((p) => macroRegionIds.has(p.region));
    }

    // 3. Certification filter
    if (state.cert !== 'all') {
      list = list.filter((p) => p.cert === state.cert);
    }

    // 4. Enforce South Korea scope & compute distance from reference point
    return list
      .filter((p) => isWithinKorea(p.lat, p.lng))
      .map((p) => ({
        ...p,
        distanceKm: haversineKm(state.refCoords.lat, state.refCoords.lng, p.lat, p.lng)
      }))
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }

  function runSearchAndRender() {
    const inputEl = document.getElementById('search-input');
    const clearBtn = document.getElementById('btn-clear-search');
    const raw = inputEl.value;
    state.rawQuery = raw;

    clearBtn.classList.toggle('hidden', raw.trim().length === 0);

    const result = window.analyzeHalalSearch(raw, window.HALAL_PLACES);
    state.searchResult = result;
    state.searchStatus = result.status;
    state.effectiveQuery = result.effectiveQuery;
    state.correctedFrom = result.correctedFrom;
    state.suggestions = result.suggestions || [];

    // PRD Requirement: If a typo matches a known keyword, automatically correct the input field!
    if (result.status === 'corrected' && !state.undoOriginalMode) {
      inputEl.value = result.effectiveQuery;
    }

    renderSearchFeedback();
    renderPlacesAndMap();
    renderOnlineStores();
  }

  function renderSearchFeedback() {
    const box = document.getElementById('search-feedback');
    if (state.scenarioActive && state.searchStatus === 'exact') {
      box.className = 'search-feedback info';
      box.innerHTML = escapeHtml(t('scenarioApplied'));
      box.classList.remove('hidden');
      return;
    }

    if (state.searchStatus === 'blocked') {
      box.className = 'search-feedback guard';
      box.textContent = t('hateSpeechBlocked');
      box.classList.remove('hidden');
      return;
    }

    if (state.searchStatus === 'corrected' && state.correctedFrom) {
      box.className = 'search-feedback info';
      box.innerHTML = `
        <div>✨ ${escapeHtml(t('typoCorrected', { orig: state.correctedFrom, fixed: state.effectiveQuery }))}</div>
        <div class="feedback-actions">
          <button type="button" class="feedback-btn" id="btn-undo-typo">${escapeHtml(t('typoUndo'))}</button>
        </div>
      `;
      box.classList.remove('hidden');
      const undoBtn = document.getElementById('btn-undo-typo');
      if (undoBtn) {
        undoBtn.addEventListener('click', () => {
          state.undoOriginalMode = true;
          document.getElementById('search-input').value = state.correctedFrom;
          state.searchResult = {
            status: 'no_results',
            effectiveQuery: state.correctedFrom,
            correctedFrom: null,
            matches: [],
            suggestions: state.suggestions
          };
          state.searchStatus = 'no_results';
          state.effectiveQuery = state.correctedFrom;
          renderSearchFeedback();
          renderPlacesAndMap();
        });
      }
      return;
    }

    if (state.searchStatus === 'unclear') {
      box.className = 'search-feedback warn';
      const btns = state.suggestions
        .map((s) => `<button type="button" class="feedback-btn suggest-pick" data-q="${escapeHtml(s)}">${escapeHtml(s)}</button>`)
        .join('');
      box.innerHTML = `
        <div>⚠️ ${escapeHtml(t('typoUnclear', { orig: state.rawQuery }))}</div>
        <div class="feedback-actions">
          <span>${escapeHtml(t('typoSuggestLabel'))}</span>
          ${btns}
        </div>
      `;
      box.classList.remove('hidden');
      box.querySelectorAll('.suggest-pick').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.undoOriginalMode = false;
          document.getElementById('search-input').value = btn.getAttribute('data-q');
          runSearchAndRender();
        });
      });
      return;
    }

    box.classList.add('hidden');
    box.innerHTML = '';
  }

  // ==================== RENDER PLACES, ONLINE FALLBACK & MAP ====================
  function renderPlacesAndMap() {
    const places = getFilteredPlaces();
    const listEl = document.getElementById('places-list');
    const fallbackEl = document.getElementById('online-fallback');
    const countBadge = document.getElementById('result-count-badge');

    countBadge.textContent = `${places.length}${t('countUnit')}`;

    // Highlight active quick chip
    document.querySelectorAll('.quick-chip').forEach((chip) => {
      const q = chip.getAttribute('data-query');
      chip.classList.toggle('active', state.effectiveQuery === q);
    });

    if (places.length === 0) {
      listEl.innerHTML = '';
      if (state.searchStatus !== 'unclear' && state.searchStatus !== 'blocked') {
        const displayQuery = state.effectiveQuery || state.rawQuery || '할랄 식품';
        const encoded = encodeURIComponent(displayQuery);
        fallbackEl.innerHTML = `
          <h3>🛒 ${escapeHtml(t('noMapResultTitle', { query: displayQuery }))}</h3>
          <p>${escapeHtml(t('noMapResultDesc'))}</p>
          <div class="online-links-list">
            ${window.ONLINE_HALAL_STORES.map((store) => {
              const href = store.urlTemplate.replace('{q}', encoded);
              return `
                <a class="online-link-card" href="${href}" target="_blank" rel="noopener noreferrer">
                  <span class="online-link-title">${escapeHtml(store.name)} <span>↗</span></span>
                  <span class="online-link-desc">${escapeHtml(store.desc)}</span>
                </a>
              `;
            }).join('')}
          </div>
        `;
        fallbackEl.classList.remove('hidden');
      } else {
        fallbackEl.classList.add('hidden');
      }
    } else {
      fallbackEl.classList.add('hidden');
      listEl.innerHTML = places
        .map((p) => {
          const badge = certBadgeInfo(p.cert, p.type);
          const isSelected = state.selectedPlaceId === p.id;
          return `
            <article class="place-card ${isSelected ? 'selected' : ''}" data-place-id="${escapeHtml(p.id)}">
              <div class="place-card-top">
                <h3 class="place-name">${escapeHtml(p.name)}</h3>
                <span class="place-distance">${formatDistance(p.distanceKm)}</span>
              </div>
              <div class="place-badges">
                <span class="badge ${badge.cls}">${badge.icon} ${escapeHtml(badge.label)}</span>
                ${p.porkFree ? `<span class="badge badge-porkfree">✓ ${escapeHtml(t('porkFreeTag'))}</span>` : ''}
              </div>
              <div class="place-meta">${escapeHtml(p.regionLabel)} · ${escapeHtml(p.cuisine)}</div>
              <div class="place-foods">${escapeHtml(p.foods.slice(0, 4).join(' · '))}</div>
            </article>
          `;
        })
        .join('');

      listEl.querySelectorAll('.place-card').forEach((card) => {
        card.addEventListener('click', () => {
          const id = card.getAttribute('data-place-id');
          const found = places.find((x) => x.id === id);
          if (found) selectPlace(found);
        });
      });
    }

    renderMapMarkers(places);
  }

  function renderMapMarkers(places) {
    if (usingSvgFallback) {
      renderSvgFallbackMap(places);
      return;
    }
    if (!map) return;

    for (const m of activeMarkers) {
      m.remove();
    }
    activeMarkers = [];

    // If user is on the Stock tab, show CVS/Halal Mart pins in addition to places
    const itemsToPlot =
      state.activeTab === 'stock'
        ? getSortedStockStores().map((s) => ({
            id: s.id,
            name: s.name,
            cert: 'mart',
            lat: s.lat,
            lng: s.lng,
            address: s.address,
            cuisine: `${s.brand} · ${s.restockWindow}`,
            foods: s.items.map((i) => `${i.name}(${i.qty})`),
            porkFree: true,
            isStockStore: true
          }))
        : places;

    for (const p of itemsToPlot) {
      const badge = certBadgeInfo(p.cert, p.type);
      const el = document.createElement('div');
      el.className = 'custom-halal-marker';
      el.innerHTML = `<div class="halal-pin ${badge.pinCls}"><span class="halal-pin-inner">${badge.icon}</span></div>`;

      const popup = new maplibregl.Popup({ offset: 26 }).setHTML(`
        <div style="min-width:200px;font-family:inherit;">
          <strong style="font-size:13.5px;color:#0f766e;">${escapeHtml(p.name)}</strong><br/>
          <span style="font-size:11.5px;color:#4b5563;">${escapeHtml(p.cuisine)}</span><br/>
          <div style="margin:5px 0;font-size:11.5px;">🍽️ ${escapeHtml(p.foods.slice(0, 4).join(', '))}</div>
          <div style="font-size:11px;color:#6b7280;">📍 ${escapeHtml(p.address)}</div>
        </div>
      `);

      el.addEventListener('click', () => {
        if (!p.isStockStore) selectPlace(p, false);
      });

      const marker = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([p.lng, p.lat])
        .setPopup(popup)
        .addTo(map);
      activeMarkers.push(marker);
    }
  }

  function selectPlace(place, openFly = true) {
    state.selectedPlaceId = place.id;
    renderPlacesAndMap();

    if (openFly && map && !usingSvgFallback) {
      map.flyTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 13), duration: 550 });
    }

    const drawer = document.getElementById('map-detail-drawer');
    const badge = certBadgeInfo(place.cert, place.type);
    const dist = haversineKm(state.refCoords.lat, state.refCoords.lng, place.lat, place.lng);
    const naverSearch = `https://map.naver.com/p/search/${encodeURIComponent(place.name)}`;

    drawer.innerHTML = `
      <div class="drawer-head">
        <div>
          <h3>${escapeHtml(place.name)}</h3>
          <div class="place-badges" style="margin-top:5px;">
            <span class="badge ${badge.cls}">${badge.icon} ${escapeHtml(badge.label)}</span>
            ${place.porkFree ? `<span class="badge badge-porkfree">✓ ${escapeHtml(t('porkFreeTag'))}</span>` : ''}
            <span class="badge badge-porkfree">${formatDistance(dist)}</span>
          </div>
        </div>
        <button type="button" class="drawer-close" id="btn-close-drawer" aria-label="${escapeHtml(t('closeBtn'))}">✕</button>
      </div>
      <div class="drawer-body">
        <div><strong>🍽️ 메뉴:</strong> ${escapeHtml(place.foods.join(', '))}</div>
        <div><strong>📍 주소:</strong> ${escapeHtml(place.address)}</div>
        <div><strong>🕒 영업:</strong> ${escapeHtml(place.hours)} (${escapeHtml(place.updatedAt)})</div>
        ${place.phone ? `<div><strong>📞 연락처:</strong> ${escapeHtml(place.phone)}</div>` : ''}
      </div>
      <div class="drawer-actions">
        <a class="drawer-link-btn" href="${naverSearch}" target="_blank" rel="noopener noreferrer">${escapeHtml(t('directionsBtn'))} ↗</a>
      </div>
    `;
    drawer.classList.remove('hidden');

    document.getElementById('btn-close-drawer').addEventListener('click', () => {
      drawer.classList.add('hidden');
      state.selectedPlaceId = null;
      renderPlacesAndMap();
    });
  }

  // ==================== REAL-TIME CONVENIENCE STORE & MART AI STOCK ANALYZER ====================
  function getSortedStockStores() {
    let stores = [...window.CVS_AND_MART_STORES];
    if (state.region !== 'all') {
      const regional = stores.filter((s) => s.region === state.region);
      if (regional.length > 0) stores = regional;
    }

    return stores
      .map((store) => {
        const items = store.items.map((item) => {
          const overrideKey = `${store.id}::${item.name}`;
          const override = state.stockOverrides[overrideKey];
          if (override) {
            return { ...item, qty: override.qty, status: override.status, userReported: true };
          }
          return item;
        });
        return {
          ...store,
          items,
          distanceKm: haversineKm(state.refCoords.lat, state.refCoords.lng, store.lat, store.lng)
        };
      })
      .sort((a, b) => a.distanceKm - b.distanceKm);
  }

  function renderStockAnalyzer() {
    const listEl = document.getElementById('stock-list');
    const tsEl = document.getElementById('stock-timestamp');
    if (!listEl) return;

    const hh = String(state.lastStockAnalyzedAt.getHours()).padStart(2, '0');
    const mm = String(state.lastStockAnalyzedAt.getMinutes()).padStart(2, '0');
    const ss = String(state.lastStockAnalyzedAt.getSeconds()).padStart(2, '0');
    tsEl.textContent = `${t('analyzedJustNow')} (${hh}:${mm}:${ss})`;

    const stores = getSortedStockStores();
    const filterItem = state.stockItemFilter;

    listEl.innerHTML = stores
      .map((store) => {
        const visibleItems =
          filterItem === 'all' ? store.items : store.items.filter((i) => i.name === filterItem);
        if (visibleItems.length === 0) return '';

        const firstItemName = visibleItems[0].name;
        return `
          <article class="stock-store-card" data-lat="${store.lat}" data-lng="${store.lng}">
            <div class="stock-store-head">
              <div>
                <span class="stock-brand-tag">${escapeHtml(store.brand)}</span>
                <strong style="font-size:13px;display:block;margin-top:3px;">${escapeHtml(store.name)}</strong>
              </div>
              <span class="place-distance">${formatDistance(store.distanceKm)}</span>
            </div>
            <div class="place-meta">📍 ${escapeHtml(store.address)}</div>
            <div class="place-meta">🚚 ${escapeHtml(store.restockWindow)} · AI 신뢰도 ${store.aiConfidence}%</div>
            <div class="stock-items-grid">
              ${visibleItems
                .map((it) => {
                  const statusCls =
                    it.status === 'high' ? 'status-high' : it.status === 'low' ? 'status-low' : 'status-out';
                  const statusLabel =
                    it.status === 'high'
                      ? `${t('stockHigh')} (${it.qty})`
                      : it.status === 'low'
                      ? `${t('stockLow')} (${it.qty})`
                      : t('stockOut');
                  return `
                    <div class="stock-item-row">
                      <span>${escapeHtml(it.name)}</span>
                      <span class="stock-status-pill ${statusCls}">${escapeHtml(statusLabel)}</span>
                    </div>
                  `;
                })
                .join('')}
            </div>
            <div class="stock-report-actions">
              <span>${escapeHtml(firstItemName)}</span>
              <div>
                <button type="button" class="btn-stock-report" data-store="${escapeHtml(store.id)}" data-item="${escapeHtml(firstItemName)}" data-action="in">${escapeHtml(t('reportInStock'))}</button>
                <button type="button" class="btn-stock-report" data-store="${escapeHtml(store.id)}" data-item="${escapeHtml(firstItemName)}" data-action="out">${escapeHtml(t('reportOutStock'))}</button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');

    listEl.querySelectorAll('.stock-store-card').forEach((card) => {
      card.addEventListener('click', (e) => {
        if (e.target.closest('.btn-stock-report')) return;
        const lat = parseFloat(card.getAttribute('data-lat'));
        const lng = parseFloat(card.getAttribute('data-lng'));
        if (map && !usingSvgFallback) {
          map.flyTo({ center: [lng, lat], zoom: 14, duration: 550 });
        }
      });
    });

    listEl.querySelectorAll('.btn-stock-report').forEach((btn) => {
      btn.addEventListener('click', () => {
        const storeId = btn.getAttribute('data-store');
        const itemName = btn.getAttribute('data-item');
        const action = btn.getAttribute('data-action');
        const key = `${storeId}::${itemName}`;
        state.stockOverrides[key] =
          action === 'in' ? { qty: 10, status: 'high' } : { qty: 0, status: 'out' };
        saveStockOverrides();
        state.lastStockAnalyzedAt = new Date();
        renderStockAnalyzer();
      });
    });

    if (state.activeTab === 'stock') {
      renderMapMarkers(getFilteredPlaces());
    }
  }

  // ==================== DEMOGRAPHICS & NATIONALITY RANKING MODAL ====================
  function renderDemographicsModal() {
    const body = document.getElementById('demographics-modal-body');
    const demo = window.MUSLIM_DEMOGRAPHICS;

    body.innerHTML = `
      <div class="demo-summary-grid">
        <div class="demo-stat-card">
          <div class="demo-stat-val">25만~30만 명</div>
          <div class="demo-stat-label">${escapeHtml(demo.totalEstimate)}</div>
        </div>
        <div class="demo-stat-card">
          <div class="demo-stat-val">75%~80%</div>
          <div class="demo-stat-label">${escapeHtml(demo.foreignShare)}</div>
        </div>
        <div class="demo-stat-card">
          <div class="demo-stat-val">20%~25%</div>
          <div class="demo-stat-label">${escapeHtml(demo.koreanShare)}</div>
        </div>
        <div class="demo-stat-card">
          <div class="demo-stat-val">${window.HALAL_LANGUAGES.length}개 언어</div>
          <div class="demo-stat-label">즉시 전환 가능 (RTL 아랍어·우르두어 포함)</div>
        </div>
      </div>

      <table class="demo-table">
        <thead>
          <tr>
            <th>순위</th>
            <th>국적 / 커뮤니티</th>
            <th>추정 비중</th>
            <th>현황 및 특징</th>
            <th>지도 언어 반영</th>
          </tr>
        </thead>
        <tbody>
          ${demo.rankings
            .map((r) => {
              const barPct = parseInt(r.estForeignShare.replace(/[^\d]/g, ''), 10) || 10;
              return `
                <tr>
                  <td><strong>#${r.rank}</strong></td>
                  <td><strong>${escapeHtml(r.country)}</strong><br/><span style="font-size:11px;color:#6b7280;">${escapeHtml(r.group)}</span></td>
                  <td>
                    <div class="share-cell">
                      <span class="share-bar-bg" title="${barPct}%"><span class="share-bar-fill" style="width:${Math.min(100, barPct)}%;"></span></span>
                      <strong>${escapeHtml(r.estForeignShare)}</strong>
                    </div>
                  </td>
                  <td style="font-size:11.5px;color:#374151;">${escapeHtml(r.populationNote)}</td>
                  <td>
                    <button type="button" class="lang-switch-chip" data-switch-lang="${escapeHtml(r.langCode)}">
                      ${escapeHtml(r.langName)} 적용
                    </button>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
      <p style="margin:12px 0 0;font-size:11.5px;color:#6b7280;">출처 및 기준: ${escapeHtml(demo.sourceNote)}</p>
    `;

    body.querySelectorAll('[data-switch-lang]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const code = btn.getAttribute('data-switch-lang');
        applyLanguage(code);
        document.getElementById('demographics-modal').classList.add('hidden');
      });
    });
  }

  // ==================== INTERACTIVE SPOTLIGHT WALKTHROUGH TOUR ====================
  let tourIndex = 0;

  function getTourSteps() {
    return [
      {
        titleKey: 'tourStep1Title',
        descKey: 'tourStep1Desc',
        preferredDir: 'up',
        getRect: () => document.querySelector('.lang-picker-wrap').getBoundingClientRect()
      },
      {
        titleKey: 'tourStep2Title',
        descKey: 'tourStep2Desc',
        preferredDir: 'left',
        getRect: () => document.querySelector('.region-section').getBoundingClientRect()
      },
      {
        titleKey: 'tourStep3Title',
        descKey: 'tourStep3Desc',
        preferredDir: 'up',
        getRect: () => document.getElementById('search-form').getBoundingClientRect()
      },
      {
        titleKey: 'tourStep4Title',
        descKey: 'tourStep4Desc',
        preferredDir: 'left',
        getRect: () => document.querySelector('.panel-tabs').getBoundingClientRect()
      }
    ];
  }

  function renderTourStep() {
    const overlay = document.getElementById('tour-overlay');
    if (!overlay || overlay.classList.contains('hidden')) return;

    const steps = getTourSteps();
    const step = steps[tourIndex];
    const rect = step.getRect();
    const pad = 6;

    const spot = document.getElementById('tour-spotlight');
    spot.style.left = `${Math.max(4, rect.left - pad)}px`;
    spot.style.top = `${Math.max(4, rect.top - pad)}px`;
    spot.style.width = `${rect.width + pad * 2}px`;
    spot.style.height = `${rect.height + pad * 2}px`;

    document.getElementById('tour-step-badge').textContent = `${tourIndex + 1} / ${steps.length}`;
    document.getElementById('tour-title').textContent = t(step.titleKey);
    document.getElementById('tour-desc').textContent = t(step.descKey);

    const prevBtn = document.getElementById('tour-prev');
    const nextBtn = document.getElementById('tour-next');
    const runBtn = document.getElementById('tour-run-demo');

    prevBtn.textContent = t('tourPrev');
    nextBtn.textContent = t('tourNext');
    runBtn.textContent = t('tourRunDemo');

    prevBtn.disabled = tourIndex === 0;
    const isLast = tourIndex === steps.length - 1;
    nextBtn.classList.toggle('hidden', isLast);
    runBtn.classList.toggle('hidden', !isLast);

    const pop = document.getElementById('tour-popover');
    const popW = 280;
    const popH = 152;
    const isRtl = document.documentElement.dir === 'rtl';

    let dir = step.preferredDir;
    if (dir === 'left' && isRtl) dir = 'right';
    if (window.innerWidth <= 840) dir = 'up';

    let left = 12;
    let top = 12;
    let arrowPos = 32;

    if (dir === 'up') {
      top = rect.bottom + pad + 12;
      const targetCenter = rect.left + rect.width / 2;
      left = Math.max(12, Math.min(window.innerWidth - popW - 12, targetCenter - popW / 2));
      arrowPos = Math.max(18, Math.min(popW - 30, targetCenter - left - 7));
    } else if (dir === 'left') {
      left = Math.min(window.innerWidth - popW - 12, rect.right + pad + 14);
      const targetMidY = rect.top + rect.height / 2;
      top = Math.max(12, Math.min(window.innerHeight - popH - 12, targetMidY - 40));
      arrowPos = Math.max(18, Math.min(popH - 28, targetMidY - top - 7));
    } else {
      left = Math.max(12, rect.left - pad - popW - 14);
      const targetMidY = rect.top + rect.height / 2;
      top = Math.max(12, Math.min(window.innerHeight - popH - 12, targetMidY - 40));
      arrowPos = Math.max(18, Math.min(popH - 28, targetMidY - top - 7));
    }

    pop.setAttribute('data-dir', dir);
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.style.setProperty('--arrow-pos', `${arrowPos}px`);
  }

  function startTour() {
    tourIndex = 0;
    document.getElementById('tour-overlay').classList.remove('hidden');
    renderTourStep();
  }

  function closeTour() {
    document.getElementById('tour-overlay').classList.add('hidden');
  }

  // ==================== EVENTS ====================
  function bindEvents() {
    const searchInput = document.getElementById('search-input');
    const searchForm = document.getElementById('search-form');

    searchForm.addEventListener('submit', (e) => {
      e.preventDefault();
      state.scenarioActive = false;
      state.undoOriginalMode = false;
      runSearchAndRender();
    });

    let debounceTimer = null;
    searchInput.addEventListener('input', () => {
      state.scenarioActive = false;
      state.undoOriginalMode = false;
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(runSearchAndRender, 260);
    });

    document.getElementById('btn-clear-search').addEventListener('click', () => {
      searchInput.value = '';
      state.scenarioActive = false;
      state.undoOriginalMode = false;
      runSearchAndRender();
      searchInput.focus();
    });

    // Quick food chips
    document.getElementById('quick-chips').addEventListener('click', (e) => {
      const chip = e.target.closest('.quick-chip');
      if (!chip) return;
      state.scenarioActive = false;
      state.undoOriginalMode = false;
      searchInput.value = chip.getAttribute('data-query');
      switchTab('places');
      runSearchAndRender();
    });

    // "할랄 음식 찾기 예시" launches the interactive spotlight tour
    document.getElementById('btn-scenario-lamb').addEventListener('click', startTour);
    document.getElementById('tour-close').addEventListener('click', closeTour);
    document.getElementById('tour-overlay').addEventListener('click', (e) => {
      if (e.target.id === 'tour-overlay') closeTour();
    });
    document.getElementById('tour-prev').addEventListener('click', () => {
      if (tourIndex > 0) {
        tourIndex -= 1;
        renderTourStep();
      }
    });
    document.getElementById('tour-next').addEventListener('click', () => {
      const steps = getTourSteps();
      if (tourIndex < steps.length - 1) {
        tourIndex += 1;
        renderTourStep();
      }
    });
    document.getElementById('tour-run-demo').addEventListener('click', () => {
      closeTour();
      state.scenarioActive = true;
      state.undoOriginalMode = false;
      state.region = 'seoul';
      state.macro = 'capital';
      state.cert = 'all';
      document.getElementById('region-select').value = 'seoul';
      populateMacroPills();
      document.querySelectorAll('.cert-chip').forEach((c) => c.classList.toggle('active', c.getAttribute('data-cert') === 'all'));
      document.getElementById('search-input').value = '양고기';
      switchTab('places');
      runSearchAndRender();
      flyToRegion('seoul');
    });
    window.addEventListener('resize', renderTourStep);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeTour();
    });

    // Region select
    document.getElementById('region-select').addEventListener('change', (e) => {
      state.region = e.target.value;
      const reg = window.KOREA_REGIONS.find((r) => r.id === state.region);
      state.macro = reg ? reg.macro : 'all';
      state.refCoords =
        !reg || reg.id === 'all'
          ? { ...window.REFERENCE_CITIES.gps }
          : { name: reg.name, lat: reg.lat, lng: reg.lng };
      updateReferenceMarker();
      populateMacroPills();
      flyToRegion(state.region);
      renderPlacesAndMap();
      renderStockAnalyzer();
    });

    // Macro region pills
    document.getElementById('region-group-pills').addEventListener('click', (e) => {
      const pill = e.target.closest('.macro-pill');
      if (!pill) return;
      state.macro = pill.getAttribute('data-macro');
      state.region = 'all';
      document.getElementById('region-select').value = 'all';
      populateMacroPills();
      if (state.macro === 'all') {
        state.refCoords = { ...window.REFERENCE_CITIES.gps };
        updateReferenceMarker();
        flyToRegion('all');
      } else {
        const firstRegion = window.KOREA_REGIONS.find((r) => r.macro === state.macro);
        if (firstRegion) {
          state.refCoords = { name: firstRegion.name, lat: firstRegion.lat, lng: firstRegion.lng };
          updateReferenceMarker();
        }
        if (firstRegion && map && !usingSvgFallback) {
          map.flyTo({
            center: [firstRegion.lng, firstRegion.lat],
            zoom: Math.max(7.2, firstRegion.zoom - 1.5),
            duration: 600
          });
        }
        document.getElementById('map-region-badge').textContent = pill.textContent;
      }
      renderPlacesAndMap();
      renderStockAnalyzer();
    });

    // Cert filter chips
    document.getElementById('cert-filter-row').addEventListener('click', (e) => {
      const chip = e.target.closest('.cert-chip');
      if (!chip) return;
      state.cert = chip.getAttribute('data-cert');
      document.querySelectorAll('.cert-chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderPlacesAndMap();
    });

    // Online category filter chips
    document.getElementById('online-category-row').addEventListener('click', (e) => {
      const chip = e.target.closest('.cert-chip');
      if (!chip) return;
      state.onlineCategory = chip.getAttribute('data-cat');
      document.querySelectorAll('#online-category-row .cert-chip').forEach((c) => c.classList.toggle('active', c === chip));
      renderOnlineStores();
    });

    // Tabs
    document.querySelectorAll('.panel-tab').forEach((tab) => {
      tab.addEventListener('click', () => {
        switchTab(tab.getAttribute('data-tab'));
      });
    });

    // Language selector
    document.getElementById('lang-select').addEventListener('change', (e) => {
      applyLanguage(e.target.value);
    });

    // Stock item filter & refresh
    document.getElementById('stock-item-filter').addEventListener('change', (e) => {
      state.stockItemFilter = e.target.value;
      renderStockAnalyzer();
    });

    document.getElementById('btn-refresh-stock').addEventListener('click', () => {
      // Simulate real-time AI re-analysis refresh
      for (const store of window.CVS_AND_MART_STORES) {
        store.aiConfidence = Math.min(99, Math.max(82, store.aiConfidence + (Math.random() > 0.5 ? 1 : -1)));
      }
      state.lastStockAnalyzedAt = new Date();
      renderStockAnalyzer();
    });

    // Reset Korea Overview button
    document.getElementById('btn-reset-korea').addEventListener('click', () => {
      state.region = 'all';
      state.macro = 'all';
      document.getElementById('region-select').value = 'all';
      populateMacroPills();
      flyToRegion('all');
      renderPlacesAndMap();
    });

    // Landmark ON/OFF toggle button
    document.getElementById('btn-toggle-landmarks').addEventListener('click', () => {
      state.landmarksEnabled = !state.landmarksEnabled;
      updateLandmarkToggleUI();
      updateLandmarkVisibility();
    });

    // Demographics modal
    const modal = document.getElementById('demographics-modal');
    document.getElementById('btn-demographics').addEventListener('click', () => {
      modal.classList.remove('hidden');
    });
    document.getElementById('btn-close-demo-modal').addEventListener('click', () => {
      modal.classList.add('hidden');
    });
    modal.addEventListener('click', (e) => {
      if (e.target === modal) modal.classList.add('hidden');
    });
  }

  function renderOnlineStores() {
    const listEl = document.getElementById('online-stores-list');
    const countEl = document.getElementById('online-count-badge');
    if (!listEl || !Array.isArray(window.ONLINE_HALAL_STORES)) return;

    const query = (state.effectiveQuery || state.rawQuery || '').trim();
    const encoded = encodeURIComponent(query);
    const stores = window.ONLINE_HALAL_STORES.filter(
      (s) => state.onlineCategory === 'all' || s.category === state.onlineCategory
    );

    if (countEl) {
      countEl.textContent = `${stores.length}${t('countUnit')}`;
    }

    listEl.innerHTML = stores
      .map((store) => {
        const hasSearchUrl = query && store.urlTemplate && store.urlTemplate.includes('{q}');
        const targetUrl = hasSearchUrl ? store.urlTemplate.replace('{q}', encoded) : store.baseUrl;
        const btnText = hasSearchUrl
          ? t('onlineSearchOrder', { query })
          : t('onlineVisitSite');
        const itemsHtml = Array.isArray(store.items) && store.items.length
          ? `<div class="online-store-items">${escapeHtml(store.items.join(' · '))}</div>`
          : '';
        return `
          <article class="online-store-card">
            <div class="online-store-top">
              <h3 class="online-store-name">${escapeHtml(store.name)}</h3>
            </div>
            <div class="online-store-badges">
              <span class="online-cat-badge">${escapeHtml(store.categoryLabel)}</span>
              <span class="online-delivery-badge">🚚 ${escapeHtml(store.deliveryNote)}</span>
            </div>
            <p class="online-store-desc">${escapeHtml(store.desc)}</p>
            ${itemsHtml}
            <div class="online-store-actions">
              <a class="online-order-btn" href="${escapeHtml(targetUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(btnText)}</a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.panel-tab').forEach((tEl) => {
      const active = tEl.getAttribute('data-tab') === tabName;
      tEl.classList.toggle('active', active);
      tEl.setAttribute('aria-selected', String(active));
    });
    document.getElementById('panel-places').classList.toggle('active', tabName === 'places');
    document.getElementById('panel-stock').classList.toggle('active', tabName === 'stock');
    document.getElementById('panel-online').classList.toggle('active', tabName === 'online');

    if (tabName === 'stock') {
      renderStockAnalyzer();
    } else if (tabName === 'online') {
      renderOnlineStores();
    } else {
      renderPlacesAndMap();
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
