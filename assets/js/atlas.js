(function () {
  'use strict';

  var YEAR_NOTES = {
    2013: '关西之行：大阪城、舞子、京都寺院、京都御所与海游馆',
    2014: '台湾环岛：台北、平溪十分、太鲁阁、台东、高雄与台南',
    2015: '故宫《石渠宝笈》、地铁通架构草图、东京与松本',
    2016: '仙台空港、手绘草图与访客贴',
    2017: '九州、北九州、横须贺与镰仓',
    2018: '东京国立博物馆、北海道、台南与东海岸',
    2019: '台铁托运单、岐阜、彦根、名古屋、冈山与濑户内海',
    2020: '日常贴纸',
    2021: '湖南省博物馆与湖北省博物馆',
    2023: '云冈石窟与河北博物院'
  };

  var CAT_LABEL = {
    stamp: '印章邮戳',
    sketch: '手绘草图',
    sticker: '贴纸票据'
  };

  var CAT_SHORT = {
    stamp: '印章',
    sketch: '草图',
    sticker: '贴纸'
  };

  function escHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function encodeAssetPath(base, relPath) {
    var cleanBase = String(base || '').replace(/\/+$/, '');
    var encodedRel = String(relPath || '')
      .replace(/^\/+/, '')
      .split('/')
      .map(encodeURIComponent)
      .join('/');
    return cleanBase + '/' + encodedRel;
  }

  function initAtlasPage() {
    var app = document.getElementById('atlas-app');
    var dataEl = document.getElementById('atlas-data');
    if (!app || !dataEl || app.dataset.atlasReady === '1') return;
    app.dataset.atlasReady = '1';

    var payload;
    try {
      payload = JSON.parse(dataEl.textContent);
    } catch (e) {
      return;
    }

    var items = Array.isArray(payload.items) ? payload.items : [];
    var thumbBase = app.dataset.thumbBase || '/assets/atlas/thumbs/';
    var fullBase = app.dataset.fullBase || thumbBase;

    var stageEl = document.getElementById('atlas-stage');
    var metaEl = document.getElementById('atlas-result-meta');
    var searchInput = document.getElementById('atlas-search');
    var searchClear = document.getElementById('atlas-search-clear');
    var catTabs = Array.from(document.querySelectorAll('[data-atlas-cat]'));
    var yearBtns = Array.from(document.querySelectorAll('[data-atlas-year]'));
    var viewBtns = Array.from(document.querySelectorAll('[data-atlas-layout]'));

    var state = {
      cat: 'all',
      year: 'all',
      query: '',
      layout: 'grouped',
      filtered: items.slice(),
      lbIndex: 0,
      lbZoomed: false
    };

    // 从 URL 查询参数恢复筛选状态
    try {
      var params = new URLSearchParams(window.location.search);
      var pCat = params.get('cat');
      var pYear = params.get('year');
      var pQ = params.get('q');
      var pLayout = params.get('view');
      if (pCat && (pCat === 'all' || CAT_LABEL[pCat])) state.cat = pCat;
      if (pYear && (/^\d{4}$/.test(pYear) || pYear === 'all')) state.year = pYear;
      if (pQ) state.query = pQ;
      if (pLayout === 'grid' || pLayout === 'grouped') state.layout = pLayout;
    } catch (e) {}

    function syncUrl() {
      if (!window.history || typeof window.history.replaceState !== 'function') return;
      try {
        var params = new URLSearchParams();
        if (state.cat !== 'all') params.set('cat', state.cat);
        if (state.year !== 'all') params.set('year', state.year);
        if (state.query.trim()) params.set('q', state.query.trim());
        if (state.layout !== 'grouped') params.set('view', state.layout);
        var qs = params.toString();
        var nextUrl = window.location.pathname + (qs ? '?' + qs : '') + window.location.hash;
        window.history.replaceState(null, '', nextUrl);
      } catch (e) {}
    }

    function syncControls() {
      catTabs.forEach(function (btn) {
        var active = btn.dataset.atlasCat === state.cat;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      yearBtns.forEach(function (btn) {
        var active = btn.dataset.atlasYear === state.year;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      viewBtns.forEach(function (btn) {
        var active = btn.dataset.atlasLayout === state.layout;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', String(active));
      });
      if (searchInput.value !== state.query) {
        searchInput.value = state.query;
      }
      searchClear.hidden = !state.query;
    }

    function renderCardHtml(item, idx) {
      var src = encodeAssetPath(thumbBase, item.file);
      var wh = (item.tw && item.th) ? ' width="' + item.tw + '" height="' + item.th + '"' : '';
      var loading = idx < 8 ? 'eager' : 'lazy';
      return (
        '<button type="button" class="atlas-card" data-atlas-id="' + item.id + '">' +
          '<div class="atlas-mat">' +
            '<img src="' + escHtml(src) + '" alt="' + escHtml(item.caption) + '" loading="' + loading + '" decoding="async"' + wh + '>' +
          '</div>' +
          '<div class="atlas-info">' +
            '<span class="atlas-caption">' + escHtml(item.caption) + '</span>' +
            '<span class="atlas-card-foot">' +
              '<span class="atlas-date">' + escHtml(item.date) + '</span>' +
              '<span class="atlas-tag"><span class="atlas-cat-dot is-' + escHtml(item.category) + '" aria-hidden="true"></span>' + escHtml(CAT_SHORT[item.category] || '') + '</span>' +
            '</span>' +
          '</div>' +
        '</button>'
      );
    }

    function render() {
      var q = state.query.trim().toLowerCase();
      var tokens = q ? q.split(/\s+/).filter(Boolean) : [];

      var filtered = items.filter(function (it) {
        if (state.cat !== 'all' && it.category !== state.cat) return false;
        if (state.year !== 'all' && String(it.year) !== String(state.year)) return false;
        if (tokens.length) {
          var hay = (it.caption + ' ' + it.date + ' ' + it.file + ' ' + (YEAR_NOTES[it.year] || '') + ' ' + (CAT_LABEL[it.category] || '')).toLowerCase();
          for (var i = 0; i < tokens.length; i += 1) {
            if (hay.indexOf(tokens[i]) === -1) return false;
          }
        }
        return true;
      });

      state.filtered = filtered;
      metaEl.textContent = filtered.length === items.length
        ? '显示全部 ' + items.length + ' 枚'
        : '显示 ' + filtered.length + ' / ' + items.length + ' 枚';

      if (!filtered.length) {
        stageEl.innerHTML =
          '<div class="atlas-empty">' +
            '<div>没有找到符合条件的图鉴条目。</div>' +
            '<button type="button" class="atlas-empty-reset" id="atlas-reset-btn">重置全部筛选</button>' +
          '</div>';
        var resetBtn = document.getElementById('atlas-reset-btn');
        if (resetBtn) {
          resetBtn.addEventListener('click', function () {
            state.cat = 'all';
            state.year = 'all';
            state.query = '';
            syncControls();
            syncUrl();
            render();
          });
        }
        return;
      }

      if (state.layout === 'grid') {
        stageEl.innerHTML =
          '<div class="atlas-grid">' +
            filtered.map(renderCardHtml).join('') +
          '</div>';
        return;
      }

      // 编年分组模式
      var groups = [];
      var byYear = Object.create(null);
      filtered.forEach(function (it) {
        if (!byYear[it.year]) {
          byYear[it.year] = [];
          groups.push({ year: it.year, list: byYear[it.year] });
        }
        byYear[it.year].push(it);
      });

      var globalIdx = 0;
      stageEl.innerHTML = groups.map(function (g) {
        var note = YEAR_NOTES[g.year] || '';
        var cards = g.list.map(function (it) {
          var html = renderCardHtml(it, globalIdx);
          globalIdx += 1;
          return html;
        }).join('');
        return (
          '<section class="atlas-year-section" aria-labelledby="atlas-y-' + g.year + '">' +
            '<div class="atlas-year-head">' +
              '<h2 class="atlas-year-title" id="atlas-y-' + g.year + '">' + g.year + '</h2>' +
              (note ? '<span class="atlas-year-note">' + escHtml(note) + '</span>' : '') +
              '<span class="atlas-year-count">' + g.list.length + ' 枚</span>' +
            '</div>' +
            '<div class="atlas-grid">' + cards + '</div>' +
          '</section>'
        );
      }).join('');
    }

    // 绑定筛选控件
    catTabs.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.cat = btn.dataset.atlasCat || 'all';
        syncControls();
        syncUrl();
        render();
      });
    });

    yearBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.year = btn.dataset.atlasYear || 'all';
        syncControls();
        syncUrl();
        render();
      });
    });

    viewBtns.forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.layout = btn.dataset.atlasLayout === 'grid' ? 'grid' : 'grouped';
        syncControls();
        syncUrl();
        render();
      });
    });

    var searchTimer = null;
    searchInput.addEventListener('input', function () {
      state.query = searchInput.value;
      searchClear.hidden = !state.query;
      clearTimeout(searchTimer);
      searchTimer = setTimeout(function () {
        syncUrl();
        render();
      }, 90);
    });

    searchClear.addEventListener('click', function () {
      state.query = '';
      syncControls();
      syncUrl();
      render();
      searchInput.focus();
    });

    // ---- 原生 <dialog> 灯箱 ----
    var dialog = document.getElementById('atlas-lightbox');
    var lbCounter = document.getElementById('atlas-lb-counter');
    var lbCat = document.getElementById('atlas-lb-cat');
    var lbZoomBtn = document.getElementById('atlas-lb-zoom');
    var lbCloseBtn = document.getElementById('atlas-lb-close');
    var lbPrevBtn = document.getElementById('atlas-lb-prev');
    var lbNextBtn = document.getElementById('atlas-lb-next');
    var lbStage = document.getElementById('atlas-lb-stage');
    var lbViewport = document.getElementById('atlas-lb-viewport');
    var lbPlate = document.getElementById('atlas-lb-plate');
    var lbImg = document.getElementById('atlas-lb-img');
    var lbLoading = document.getElementById('atlas-lb-loading');
    var lbCaption = document.getElementById('atlas-lb-caption');
    var lbSub = document.getElementById('atlas-lb-sub');

    var loadToken = 0;

    function setZoom(zoomed) {
      state.lbZoomed = Boolean(zoomed);
      lbViewport.classList.toggle('is-zoomed', state.lbZoomed);
      lbZoomBtn.textContent = state.lbZoomed ? '适应屏幕' : '放大查看';
      if (!state.lbZoomed) {
        lbViewport.scrollTop = 0;
        lbViewport.scrollLeft = 0;
      }
    }

    function preloadAdjacent(idx) {
      var neighbors = [idx + 1, idx - 1];
      neighbors.forEach(function (nIdx) {
        var neighbor = state.filtered[nIdx];
        if (!neighbor) return;
        var img = new Image();
        img.src = encodeAssetPath(fullBase, neighbor.file);
      });
    }

    function renderLightboxSlide() {
      var list = state.filtered;
      var item = list[state.lbIndex];
      if (!item) return;

      setZoom(false);
      lbCounter.textContent = (state.lbIndex + 1) + ' / ' + list.length;
      lbCat.innerHTML = '<span class="atlas-cat-dot is-' + escHtml(item.category) + '" aria-hidden="true"></span>' + escHtml(CAT_LABEL[item.category] || '');
      lbCaption.textContent = item.caption;
      lbSub.textContent = item.date + (item.w && item.h ? ' · ' + item.w + ' × ' + item.h + ' px' : '');
      lbPrevBtn.disabled = state.lbIndex <= 0;
      lbNextBtn.disabled = state.lbIndex >= list.length - 1;

      var thumbUrl = encodeAssetPath(thumbBase, item.file);
      var fullUrl = encodeAssetPath(fullBase, item.file);
      var token = ++loadToken;

      lbImg.alt = item.caption;
      lbImg.src = thumbUrl;

      if (fullUrl !== thumbUrl) {
        lbLoading.hidden = false;
        var hi = new Image();
        hi.onload = function () {
          if (token !== loadToken) return;
          lbImg.src = fullUrl;
          lbLoading.hidden = true;
        };
        hi.onerror = function () {
          if (token !== loadToken) return;
          lbLoading.hidden = true;
        };
        hi.src = fullUrl;
      } else {
        lbLoading.hidden = true;
      }

      preloadAdjacent(state.lbIndex);
    }

    function openLightboxById(id) {
      var idx = state.filtered.findIndex(function (it) { return it.id === id; });
      if (idx === -1) return;
      state.lbIndex = idx;
      renderLightboxSlide();
      if (!dialog.open) {
        if (typeof dialog.showModal === 'function') {
          dialog.showModal();
        } else {
          dialog.setAttribute('open', '');
        }
      }
    }

    function closeLightbox() {
      if (!dialog.open) return;
      if (typeof dialog.close === 'function') {
        dialog.close();
      } else {
        dialog.removeAttribute('open');
      }
    }

    function stepSlide(delta) {
      var next = state.lbIndex + delta;
      if (next < 0 || next >= state.filtered.length) return;
      state.lbIndex = next;
      renderLightboxSlide();
    }

    stageEl.addEventListener('click', function (ev) {
      var card = ev.target.closest('.atlas-card[data-atlas-id]');
      if (!card) return;
      var id = Number(card.dataset.atlasId);
      if (id) openLightboxById(id);
    });

    lbCloseBtn.addEventListener('click', closeLightbox);
    lbPrevBtn.addEventListener('click', function () { stepSlide(-1); });
    lbNextBtn.addEventListener('click', function () { stepSlide(1); });
    lbZoomBtn.addEventListener('click', function () { setZoom(!state.lbZoomed); });
    lbImg.addEventListener('click', function () { setZoom(!state.lbZoomed); });

    // 点击灯箱内空白暗区关闭（兼顾全屏 dialog 布局 + Safari 无 closedBy 降级）
    var pressedBackdrop = false;
    function isBackdropTarget(target) {
      return target === dialog || target === lbStage || target === lbViewport;
    }
    dialog.addEventListener('pointerdown', function (ev) {
      pressedBackdrop = isBackdropTarget(ev.target);
    });
    dialog.addEventListener('pointerup', function (ev) {
      if (pressedBackdrop && isBackdropTarget(ev.target)) {
        closeLightbox();
      }
      pressedBackdrop = false;
    });

    dialog.addEventListener('keydown', function (ev) {
      if (!dialog.open) return;
      if (ev.key === 'ArrowLeft' || ev.key === 'k' || ev.key === 'K') {
        ev.preventDefault();
        stepSlide(-1);
      } else if (ev.key === 'ArrowRight' || ev.key === 'j' || ev.key === 'J') {
        ev.preventDefault();
        stepSlide(1);
      } else if (ev.key === 'z' || ev.key === 'Z') {
        ev.preventDefault();
        setZoom(!state.lbZoomed);
      }
    });

    // 移动端左右滑动切图（未放大时启用）
    var touchX = 0;
    var touchY = 0;
    var tracking = false;
    lbStage.addEventListener('touchstart', function (ev) {
      if (state.lbZoomed || ev.touches.length !== 1) {
        tracking = false;
        return;
      }
      tracking = true;
      touchX = ev.touches[0].clientX;
      touchY = ev.touches[0].clientY;
    }, { passive: true });

    lbStage.addEventListener('touchend', function (ev) {
      if (!tracking || ev.changedTouches.length !== 1) return;
      tracking = false;
      var dx = ev.changedTouches[0].clientX - touchX;
      var dy = ev.changedTouches[0].clientY - touchY;
      if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.2) {
        stepSlide(dx < 0 ? 1 : -1);
      }
    }, { passive: true });

    syncControls();
    render();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAtlasPage);
  } else {
    initAtlasPage();
  }
})();
