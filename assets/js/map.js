(function () {
  'use strict';

  var MAPLIBRE_JS_URLS = [
    'https://cdn.jsdelivr.net/npm/maplibre-gl@5.1.0/dist/maplibre-gl.js',
    'https://unpkg.com/maplibre-gl@5.1.0/dist/maplibre-gl.js'
  ];

  var OPENFREEMAP_STYLES = {
    light: 'https://tiles.openfreemap.org/styles/positron',
    dark: 'https://tiles.openfreemap.org/styles/dark'
  };

  var LENSES = {
    all: { center: [82, 37], zoom: 2.15, pitch: 12 },
    jp:  { center: [137.8, 37.8], zoom: 5.0, pitch: 24 },
    tw:  { center: [120.95, 23.7], zoom: 7.2, pitch: 22 },
    cn:  { center: [106.5, 35.0], zoom: 3.6, pitch: 16 },
    uk:  { center: [-1.4, 51.6], zoom: 6.8, pitch: 24 }
  };

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatCoords(lat, lng) {
    var ns = lat >= 0 ? 'N' : 'S';
    var ew = lng >= 0 ? 'E' : 'W';
    return Math.abs(lat).toFixed(2) + '°' + ns + ', ' + Math.abs(lng).toFixed(2) + '°' + ew;
  }

  function getSiteTheme() {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  }

  function isReducedMotion() {
    return (typeof prefersReducedMotion === 'function' && prefersReducedMotion()) ||
      (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function loadScriptWithFallback(urls) {
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    return new Promise(function (resolve, reject) {
      var idx = 0;
      function tryNext() {
        if (window.maplibregl) {
          resolve(window.maplibregl);
          return;
        }
        if (idx >= urls.length) {
          reject(new Error('MapLibre script failed to load'));
          return;
        }
        var script = document.createElement('script');
        script.src = urls[idx];
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.onload = function () {
          if (window.maplibregl) resolve(window.maplibregl);
          else {
            idx += 1;
            tryNext();
          }
        };
        script.onerror = function () {
          idx += 1;
          tryNext();
        };
        document.head.appendChild(script);
      }
      tryNext();
    });
  }

  function initMapPage() {
    var app = document.getElementById('map-app');
    var dataEl = document.getElementById('map-data');
    if (!app || !dataEl || app.dataset.mapReady === '1') return;
    app.dataset.mapReady = '1';

    var payload;
    try {
      payload = JSON.parse(dataEl.textContent);
    } catch (e) {
      return;
    }

    var places = Array.isArray(payload.places) ? payload.places : [];
    var routes = Array.isArray(payload.routes) ? payload.routes : [];
    var placeById = Object.create(null);
    places.forEach(function (p) {
      placeById[p.id] = p;
    });

    var thumbBase = (app.dataset.thumbBase || 'https://img.jon.observer/atlas/thumbs/').replace(/\/+$/, '');
    var dossierEl = document.getElementById('map-dossier');
    var tooltipEl = document.getElementById('map-tooltip');
    var overlayEl = document.getElementById('map-status-overlay');
    var playbackBanner = document.getElementById('map-playback-banner');
    var playbackText = document.getElementById('map-playback-text');
    var playBtn = document.getElementById('map-play-btn');
    var projBtn = document.getElementById('map-proj-btn');
    var lensBtns = Array.from(document.querySelectorAll('[data-map-lens]'));
    var typeBtns = Array.from(document.querySelectorAll('[data-map-type]'));

    var state = {
      theme: getSiteTheme(),
      lens: 'all',
      typeFilter: 'all',
      selectedId: null,
      projection: 'globe',
      playing: false,
      activeRouteIdx: -1
    };

    // 从 URL 查询参数恢复状态（支持分享单城直达链接及浏览器返回复原）
    try {
      var params = new URLSearchParams(window.location.search);
      var pPlace = params.get('place');
      var pLens = params.get('lens');
      var pType = params.get('type');
      if (pLens && LENSES[pLens]) state.lens = pLens;
      if (pType && ['all', 'photo', 'stamp', 'blog', 'thought'].indexOf(pType) !== -1) state.typeFilter = pType;
      if (pPlace && placeById[pPlace]) state.selectedId = pPlace;
    } catch (e) {}

    var map = null;
    var mapLoaded = false;
    var playTimer = null;

    function syncUrl() {
      if (!window.history || typeof window.history.replaceState !== 'function') return;
      try {
        var params = new URLSearchParams();
        if (state.selectedId) params.set('place', state.selectedId);
        else if (state.lens !== 'all') params.set('lens', state.lens);
        if (state.typeFilter !== 'all') params.set('type', state.typeFilter);
        var qs = params.toString();
        window.history.replaceState(null, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
      } catch (e) {}
    }

    function getFilteredPlaces() {
      if (state.typeFilter === 'all') return places;
      return places.filter(function (p) {
        return Array.isArray(p.types) && p.types.indexOf(state.typeFilter) !== -1;
      });
    }

    function syncToolbarState() {
      lensBtns.forEach(function (btn) {
        var active = btn.dataset.mapLens === state.lens;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      typeBtns.forEach(function (btn) {
        var active = btn.dataset.mapType === state.typeFilter;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      if (projBtn) {
        projBtn.textContent = state.projection === 'globe' ? '切换平面投影' : '切换 3D 地球仪';
        projBtn.setAttribute('aria-pressed', String(state.projection === 'mercator'));
      }
    }

    function buildPlacesGeoJSON() {
      return {
        type: 'FeatureCollection',
        features: getFilteredPlaces().map(function (p) {
          return {
            type: 'Feature',
            properties: {
              id: p.id,
              name: p.name.split(' · ')[0],
              hub: p.hub ? 1 : 0,
              selected: p.id === state.selectedId ? 1 : 0
            },
            geometry: {
              type: 'Point',
              coordinates: [p.lng, p.lat]
            }
          };
        })
      };
    }

    function buildRoutesGeoJSON() {
      return {
        type: 'FeatureCollection',
        features: routes.map(function (r, idx) {
          return {
            type: 'Feature',
            properties: { idx: idx, year: r.year },
            geometry: {
              type: 'LineString',
              coordinates: r.stops.map(function (id) {
                var stop = placeById[id];
                return [stop.lng, stop.lat];
              })
            }
          };
        })
      };
    }

    function applyGlobeAndSky() {
      if (!map) return;
      var isDark = state.theme === 'dark';
      try {
        map.setProjection({ type: state.projection });
      } catch (e) {}
      try {
        if (state.projection === 'globe') {
          map.setSky(isDark ? {
            'sky-color': '#181615',
            'horizon-color': '#2b2621',
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.72, 5, 0.3, 7, 0]
          } : {
            'sky-color': '#e8e3d8',
            'horizon-color': '#f5f2eb',
            'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.78, 5, 0.35, 7, 0]
          });
        } else {
          map.setSky(undefined);
        }
      } catch (e) {}
    }

    function mountDataLayers() {
      if (!map) return;
      var isDark = state.theme === 'dark';
      var red = isDark ? '#e06452' : '#d24936';
      var strokeCol = isDark ? '#22201e' : '#ffffff';
      var labelCol = isDark ? '#f0ece4' : '#1f1d1a';
      var haloCol = isDark ? 'rgba(25,24,23,0.9)' : 'rgba(250,249,247,0.92)';

      var routesGeo = buildRoutesGeoJSON();
      if (map.getSource('routes')) {
        map.getSource('routes').setData(routesGeo);
      } else {
        map.addSource('routes', { type: 'geojson', data: routesGeo });
        map.addLayer({
          id: 'routes-line',
          type: 'line',
          source: 'routes',
          paint: {
            'line-color': red,
            'line-width': ['case', ['==', ['get', 'idx'], state.activeRouteIdx], 3.4, 1.8],
            'line-opacity': ['case', ['==', ['get', 'idx'], state.activeRouteIdx], 0.95, 0.55],
            'line-dasharray': [2.5, 2.5]
          }
        });
      }

      var placesGeo = buildPlacesGeoJSON();
      if (map.getSource('places')) {
        map.getSource('places').setData(placesGeo);
      } else {
        map.addSource('places', { type: 'geojson', data: placesGeo });
        map.addLayer({
          id: 'places-ring',
          type: 'circle',
          source: 'places',
          paint: {
            'circle-radius': ['case', ['==', ['get', 'selected'], 1], 14, ['==', ['get', 'hub'], 1], 11, 8],
            'circle-color': red,
            'circle-opacity': ['case', ['==', ['get', 'selected'], 1], 0.28, 0.16],
            'circle-stroke-color': red,
            'circle-stroke-width': ['case', ['==', ['get', 'selected'], 1], 2, 1],
            'circle-stroke-opacity': ['case', ['==', ['get', 'selected'], 1], 0.95, 0.45]
          }
        });
        map.addLayer({
          id: 'places-core',
          type: 'circle',
          source: 'places',
          paint: {
            'circle-radius': ['case', ['==', ['get', 'selected'], 1], 6.5, ['==', ['get', 'hub'], 1], 5.4, 4.2],
            'circle-color': red,
            'circle-stroke-color': strokeCol,
            'circle-stroke-width': 1.8
          }
        });
        map.addLayer({
          id: 'places-label',
          type: 'symbol',
          source: 'places',
          layout: {
            'text-field': ['get', 'name'],
            'text-size': ['interpolate', ['linear'], ['zoom'], 2, 11, 6, 12.5],
            'text-offset': [0, 1.35],
            'text-anchor': 'top',
            'text-allow-overlap': false,
            'text-optional': true
          },
          paint: {
            'text-color': labelCol,
            'text-halo-color': haloCol,
            'text-halo-width': 1.8
          }
        });
      }
    }

    function syncMapVisuals() {
      if (!map || !mapLoaded) return;
      var placesSrc = map.getSource('places');
      if (placesSrc) placesSrc.setData(buildPlacesGeoJSON());
      if (map.getLayer('routes-line')) {
        map.setPaintProperty('routes-line', 'line-width', ['case', ['==', ['get', 'idx'], state.activeRouteIdx], 3.4, 1.8]);
        map.setPaintProperty('routes-line', 'line-opacity', ['case', ['==', ['get', 'idx'], state.activeRouteIdx], 0.95, 0.55]);
      }
    }

    function flyCamera(opts) {
      if (!map) return;
      if (isReducedMotion()) {
        map.jumpTo({ center: opts.center, zoom: opts.zoom, pitch: opts.pitch || 0 });
      } else {
        map.flyTo({
          center: opts.center,
          zoom: opts.zoom,
          pitch: opts.pitch || 0,
          duration: opts.duration || 950,
          essential: true
        });
      }
    }

    function renderDossier() {
      if (!dossierEl) return;

      if (!state.selectedId) {
        var filtered = getFilteredPlaces();
        var totalStamps = filtered.reduce(function (acc, p) { return acc + (p.stampTotal || 0); }, 0);
        var photoSet = Object.create(null);
        var blogSet = Object.create(null);
        filtered.forEach(function (p) {
          (p.photos || []).forEach(function (x) { photoSet[x.url] = true; });
          (p.blogs || []).forEach(function (x) { blogSet[x.url] = true; });
        });

        var groups = [
          ['日本', filtered.filter(function (p) { return p.region === 'jp'; })],
          ['台湾', filtered.filter(function (p) { return p.region === 'tw'; })],
          ['中国大陆与港澳', filtered.filter(function (p) { return p.region === 'cn'; })],
          ['英国', filtered.filter(function (p) { return p.region === 'uk'; })]
        ];

        dossierEl.innerHTML =
          '<div class="map-dossier-kicker">FOOTPRINT ARCHIVE · 2005–2026</div>' +
          '<h2 class="map-dossier-title">足迹档案总览</h2>' +
          '<p class="map-dossier-summary">点击左侧地球仪上的朱砂标点，或从下方索引选择地点，展开该地关联的摄影画册、手写日记印章、游记日志与日常想法。</p>' +
          '<div class="map-stat-row" aria-label="当前筛选统计">' +
            '<div class="map-stat-box"><span class="map-stat-num">' + filtered.length + '</span><span class="map-stat-lbl">座地点</span></div>' +
            '<div class="map-stat-box"><span class="map-stat-num">' + Object.keys(photoSet).length + '</span><span class="map-stat-lbl">组相册</span></div>' +
            '<div class="map-stat-box"><span class="map-stat-num">' + totalStamps + '</span><span class="map-stat-lbl">枚图章</span></div>' +
            '<div class="map-stat-box"><span class="map-stat-num">' + Object.keys(blogSet).length + '</span><span class="map-stat-lbl">篇日志</span></div>' +
          '</div>' +
          groups.map(function (g) {
            if (!g[1].length) return '';
            return (
              '<h3 class="map-region-heading">' + escHtml(g[0]) + '（' + g[1].length + '）</h3>' +
              '<ul class="map-place-pills" role="list">' +
                g[1].map(function (p) {
                  return (
                    '<li><button type="button" class="map-place-pill" data-pick-place="' + escHtml(p.id) + '">' +
                      '<span>' + escHtml(p.name) + '</span>' +
                      '<span class="map-mini-dots" aria-hidden="true">' +
                        p.types.map(function (t) { return '<i class="is-' + escHtml(t) + '"></i>'; }).join('') +
                      '</span>' +
                    '</button></li>'
                  );
                }).join('') +
              '</ul>'
            );
          }).join('');

        dossierEl.querySelectorAll('[data-pick-place]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            selectPlace(btn.dataset.pickPlace, true);
          });
        });
        dossierEl.scrollTop = 0;
        return;
      }

      var p = placeById[state.selectedId];
      if (!p) return;
      var atlasUrl = p.atlasQuery ? '/atlas/?q=' + encodeURIComponent(p.atlasQuery) : '/atlas/';

      var photosHtml = (p.photos && p.photos.length) ? (
        '<section class="map-sec">' +
          '<h3 class="map-sec-head"><span class="map-sec-label"><span class="map-dot is-photo" aria-hidden="true"></span>摄影画册（' + p.photos.length + '）</span></h3>' +
          '<div class="map-photo-list">' +
            p.photos.map(function (ph) {
              return (
                '<a class="map-photo-card" href="' + escHtml(ph.url) + '" data-no-preview>' +
                  '<img src="' + escHtml(ph.cover) + '" alt="' + escHtml(ph.title) + '" loading="lazy" decoding="async">' +
                  '<div>' +
                    '<div class="map-photo-title">' + escHtml(ph.title) + '</div>' +
                    '<div class="map-photo-meta">' + escHtml(ph.meta) + '</div>' +
                  '</div>' +
                '</a>'
              );
            }).join('') +
          '</div>' +
        '</section>'
      ) : '';

      var stampsHtml = (p.stampTotal > 0 && p.stamps && p.stamps.length) ? (
        '<section class="map-sec">' +
          '<h3 class="map-sec-head">' +
            '<span class="map-sec-label"><span class="map-dot is-stamp" aria-hidden="true"></span>纸上图鉴印章（' + p.stampTotal + ' 枚）</span>' +
            '<a class="map-sec-more" href="' + escHtml(atlasUrl) + '">在图鉴中查看 →</a>' +
          '</h3>' +
          '<div class="map-stamp-grid">' +
            p.stamps.map(function (st) {
              var src = thumbBase + '/' + st.file.split('/').map(encodeURIComponent).join('/');
              return (
                '<a class="map-stamp-cell" href="' + escHtml(atlasUrl) + '" title="' + escHtml(st.caption + ' (' + st.date + ')') + '" aria-label="在纸上图鉴查看：' + escHtml(st.caption) + '" data-no-preview>' +
                  '<img src="' + escHtml(src) + '" alt="' + escHtml(st.caption) + '" loading="lazy" decoding="async">' +
                '</a>'
              );
            }).join('') +
          '</div>' +
        '</section>'
      ) : '';

      var blogsHtml = (p.blogs && p.blogs.length) ? (
        '<section class="map-sec">' +
          '<h3 class="map-sec-head"><span class="map-sec-label"><span class="map-dot is-blog" aria-hidden="true"></span>相关日志与项目（' + p.blogs.length + '）</span></h3>' +
          '<ul class="map-entry-list" role="list">' +
            p.blogs.map(function (b) {
              return (
                '<li><a class="map-entry-link" href="' + escHtml(b.url) + '">' +
                  '<span>' + escHtml(b.title) + '</span>' +
                  '<span class="map-entry-date">' + escHtml(b.date) + '</span>' +
                '</a></li>'
              );
            }).join('') +
          '</ul>' +
        '</section>'
      ) : '';

      var thoughtsHtml = (p.thoughts && p.thoughts.length) ? (
        '<section class="map-sec">' +
          '<h3 class="map-sec-head"><span class="map-sec-label"><span class="map-dot is-thought" aria-hidden="true"></span>日常想法（' + p.thoughts.length + '）</span></h3>' +
          '<ul class="map-entry-list" role="list">' +
            p.thoughts.map(function (th) {
              return (
                '<li><a class="map-entry-link" href="' + escHtml(th.url) + '">' +
                  '<span>' + escHtml(th.title) + '</span>' +
                  '<span class="map-entry-date">' + escHtml(th.date) + '</span>' +
                '</a></li>'
              );
            }).join('') +
          '</ul>' +
        '</section>'
      ) : '';

      dossierEl.innerHTML =
        '<button type="button" class="map-dossier-back" id="map-dossier-back">← 返回全部足迹索引</button>' +
        '<div class="map-dossier-kicker">' + escHtml(p.regionLabel) + ' · ' + escHtml(p.en) + '</div>' +
        '<h2 class="map-dossier-title">' + escHtml(p.name) + '</h2>' +
        '<div class="map-dossier-coords">' + formatCoords(p.lat, p.lng) + ' · 到访年份 ' + p.years.join(' / ') + '</div>' +
        '<p class="map-dossier-summary">' + escHtml(p.summary) + '</p>' +
        photosHtml + stampsHtml + blogsHtml + thoughtsHtml;

      var backBtn = document.getElementById('map-dossier-back');
      if (backBtn) {
        backBtn.addEventListener('click', function () {
          state.selectedId = null;
          renderDossier();
          syncMapVisuals();
          syncUrl();
        });
      }
      dossierEl.scrollTop = 0;
    }

    function selectPlace(id, shouldFly) {
      if (!placeById[id]) return;
      state.selectedId = id;
      renderDossier();
      syncMapVisuals();
      syncUrl();
      if (shouldFly) {
        var p = placeById[id];
        flyCamera({
          center: [p.lng, p.lat],
          zoom: p.region === 'tw' ? 9.0 : (p.region === 'uk' ? 7.6 : 7.2),
          pitch: state.projection === 'globe' ? 28 : 0,
          duration: 950
        });
      }
    }

    function flyLens(lensKey) {
      if (!LENSES[lensKey]) return;
      state.lens = lensKey;
      syncToolbarState();
      syncUrl();
      var L = LENSES[lensKey];
      flyCamera({
        center: L.center,
        zoom: L.zoom,
        pitch: state.projection === 'globe' ? L.pitch : 0,
        duration: 1000
      });
    }

    function stopPlayback() {
      if (!state.playing) return;
      state.playing = false;
      clearInterval(playTimer);
      playTimer = null;
      state.activeRouteIdx = -1;
      if (playBtn) {
        playBtn.classList.remove('is-playing');
        playBtn.setAttribute('aria-pressed', 'false');
        playBtn.textContent = '▶ 播放足迹航线';
      }
      if (playbackBanner) playbackBanner.hidden = true;
      syncMapVisuals();
    }

    function startPlayback() {
      if (!routes.length) return;
      state.playing = true;
      if (playBtn) {
        playBtn.classList.add('is-playing');
        playBtn.setAttribute('aria-pressed', 'true');
        playBtn.textContent = '■ 停止播放';
      }
      if (playbackBanner) playbackBanner.hidden = false;

      var step = 0;
      function tick() {
        var r = routes[step % routes.length];
        state.activeRouteIdx = step % routes.length;
        if (playbackText) playbackText.textContent = r.label;
        var stops = r.stops.map(function (id) { return placeById[id]; }).filter(Boolean);
        if (stops.length) {
          var mid = stops[Math.floor(stops.length / 2)];
          flyCamera({
            center: [mid.lng, mid.lat],
            zoom: r.year === 2016 ? 3.2 : 4.4,
            pitch: state.projection === 'globe' ? 22 : 0,
            duration: 1150
          });
          selectPlace(stops[stops.length - 1].id, false);
        }
        step += 1;
      }
      tick();
      playTimer = setInterval(tick, 2800);
    }

    function showOverlay(html) {
      if (!overlayEl) return;
      overlayEl.innerHTML = html;
      overlayEl.hidden = false;
    }

    function hideOverlay() {
      if (!overlayEl) return;
      overlayEl.hidden = true;
    }

    function mountMapLibre() {
      showOverlay('<span>正在加载 3D 地球仪与矢量底图…</span>');
      loadScriptWithFallback(MAPLIBRE_JS_URLS).then(function (maplibregl) {
        var initial = state.selectedId && placeById[state.selectedId]
          ? {
              center: [placeById[state.selectedId].lng, placeById[state.selectedId].lat],
              zoom: placeById[state.selectedId].region === 'tw' ? 9.0 : 7.2,
              pitch: 26
            }
          : LENSES[state.lens];

        map = new maplibregl.Map({
          container: 'map-canvas',
          style: OPENFREEMAP_STYLES[state.theme],
          center: initial.center,
          zoom: initial.zoom,
          pitch: initial.pitch,
          renderWorldCopies: false
        });
        window.__jonMap = map;

        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-right');

        map.on('style.load', function () {
          applyGlobeAndSky();
          mountDataLayers();
          mapLoaded = true;
          hideOverlay();
        });

        map.on('error', function () {
          if (!mapLoaded) {
            showOverlay(
              '<div>矢量地图底图暂时无法连接（可能受当前网络环境限制），右侧 39 城足迹档案仍可正常浏览。</div>' +
              '<button type="button" class="map-fallback-btn" id="map-retry-btn">重试加载底图</button>'
            );
            var retry = document.getElementById('map-retry-btn');
            if (retry) {
              retry.addEventListener('click', function () {
                if (map) {
                  try { map.remove(); } catch (e) {}
                  map = null;
                  mapLoaded = false;
                }
                mountMapLibre();
              });
            }
          }
        });

        function handlePinClick(ev) {
          var id = ev.features && ev.features[0] && ev.features[0].properties && ev.features[0].properties.id;
          if (id) {
            stopPlayback();
            selectPlace(id, false);
          }
        }

        map.on('click', 'places-core', handlePinClick);
        map.on('click', 'places-ring', handlePinClick);

        function showTooltip(ev) {
          map.getCanvas().style.cursor = 'pointer';
          if (!tooltipEl) return;
          var id = ev.features && ev.features[0] && ev.features[0].properties && ev.features[0].properties.id;
          var p = id && placeById[id];
          if (!p) return;
          var parts = [];
          if (p.photos && p.photos.length) parts.push(p.photos.length + ' 相册');
          if (p.stampTotal) parts.push(p.stampTotal + ' 印章');
          if (p.blogs && p.blogs.length) parts.push(p.blogs.length + ' 日志');
          if (p.thoughts && p.thoughts.length) parts.push(p.thoughts.length + ' 想法');
          tooltipEl.innerHTML =
            '<div class="map-tooltip-name">' + escHtml(p.name) + '</div>' +
            '<div class="map-tooltip-meta">' + escHtml(p.years.join('/') + (parts.length ? ' · ' + parts.join(' · ') : '')) + '</div>';
          var rect = map.getCanvasContainer().getBoundingClientRect();
          var x = Math.min(ev.point.x + 14, Math.max(12, rect.width - 228));
          var y = Math.max(12, ev.point.y - 52);
          tooltipEl.style.left = x + 'px';
          tooltipEl.style.top = y + 'px';
          tooltipEl.classList.add('is-visible');
        }

        function hideTooltip() {
          map.getCanvas().style.cursor = '';
          if (tooltipEl) tooltipEl.classList.remove('is-visible');
        }

        map.on('mousemove', 'places-core', showTooltip);
        map.on('mousemove', 'places-ring', showTooltip);
        map.on('mouseleave', 'places-core', hideTooltip);
        map.on('mouseleave', 'places-ring', hideTooltip);
      }).catch(function () {
        showOverlay(
          '<div>地图引擎脚本暂时无法加载，请检查网络连接；右侧 39 城足迹档案仍可直接点击浏览。</div>' +
          '<button type="button" class="map-fallback-btn" id="map-retry-btn">重试加载</button>'
        );
        var retry = document.getElementById('map-retry-btn');
        if (retry) {
          retry.addEventListener('click', mountMapLibre);
        }
      });
    }

    // 绑定控件事件
    lensBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        stopPlayback();
        flyLens(btn.dataset.mapLens);
      });
    });

    typeBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        stopPlayback();
        state.typeFilter = btn.dataset.mapType || 'all';
        if (state.selectedId) {
          var cur = placeById[state.selectedId];
          if (cur && state.typeFilter !== 'all' && cur.types.indexOf(state.typeFilter) === -1) {
            state.selectedId = null;
          }
        }
        syncToolbarState();
        syncMapVisuals();
        renderDossier();
        syncUrl();
      });
    });

    if (playBtn) {
      playBtn.addEventListener('click', function () {
        if (state.playing) stopPlayback();
        else startPlayback();
      });
    }

    if (projBtn) {
      projBtn.addEventListener('click', function () {
        state.projection = state.projection === 'globe' ? 'mercator' : 'globe';
        syncToolbarState();
        applyGlobeAndSky();
        if (map && state.projection === 'mercator') {
          map.easeTo({ pitch: 0, duration: isReducedMotion() ? 0 : 450 });
        }
      });
    }

    document.addEventListener('keydown', function (ev) {
      if (ev.key !== 'Escape') return;
      if (state.playing) {
        stopPlayback();
      } else if (state.selectedId) {
        state.selectedId = null;
        renderDossier();
        syncMapVisuals();
        syncUrl();
      }
    });

    // 监听全站日/夜主题切换，自动切换 OpenFreeMap 底图与大气层色
    if (typeof MutationObserver === 'function') {
      var themeObserver = new MutationObserver(function () {
        var nextTheme = getSiteTheme();
        if (nextTheme === state.theme) return;
        state.theme = nextTheme;
        if (map) {
          mapLoaded = false;
          map.setStyle(OPENFREEMAP_STYLES[state.theme]);
        }
      });
      themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ['data-theme']
      });
    }

    // 初始渲染
    syncToolbarState();
    renderDossier();
    mountMapLibre();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initMapPage, { once: true });
  } else {
    initMapPage();
  }
})();
