(function() {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  const SERIES = [
    { key: 'movie', label: '影', full: '影视', color: 'var(--ink-movie)' },
    { key: 'book', label: '书', full: '书籍', color: 'var(--ink-book)' },
    { key: 'game', label: '游', full: '游戏', color: 'var(--ink-game)' }
  ];

  const SERIES_BY_KEY = {
    movie: SERIES[0],
    book: SERIES[1],
    game: SERIES[2]
  };

  const STAR_NAMES = {
    5: '五星',
    4: '四星',
    3: '三星',
    2: '二星',
    1: '一星'
  };

  // 刚使用豆瓣时一次性集中补标历史条目的异常年份：图表中标灰、打星号，不计入峰值与年均统计
  const EXCLUDED_YEARS = new Set([2009]);

  function svgEl(tag, attrs, text) {
    const el = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      Object.keys(attrs).forEach((k) => {
        if (attrs[k] !== null && attrs[k] !== undefined) {
          el.setAttribute(k, String(attrs[k]));
        }
      });
    }
    if (text !== undefined) {
      el.textContent = String(text);
    }
    return el;
  }

  function formatInt(n) {
    return Number(n || 0).toLocaleString('en-US');
  }

  function formatPct(part, total) {
    if (!total) return '0.0%';
    return ((part / total) * 100).toFixed(1) + '%';
  }

  function niceScale(maxVal) {
    if (maxVal <= 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };
    const candidates = [1, 2, 3, 5, 10, 20, 25, 50, 100, 200];
    let step = 100;
    for (let i = 0; i < candidates.length; i++) {
      const s = candidates[i];
      const count = Math.ceil(maxVal / s);
      if (count >= 3 && count <= 5) {
        step = s;
        break;
      }
    }
    if (Math.ceil(maxVal / step) > 6) {
      step = Math.pow(10, Math.floor(Math.log10(maxVal))) / 2;
    }
    const topTick = Math.ceil(maxVal / step) * step;
    const ticks = [];
    for (let v = 0; v <= topTick; v += step) {
      ticks.push(v);
    }
    const max = topTick === maxVal ? topTick + step * 0.12 : topTick;
    return { max, ticks };
  }

  function aggregateData(raw) {
    const byType = {
      book: raw.book || [],
      movie: raw.movie || [],
      game: raw.game || []
    };

    const yearSet = new Set();
    const yearBuckets = {};
    const typeSummary = {};

    ['book', 'movie', 'game'].forEach((type) => {
      const list = byType[type];
      let ratedCount = 0;
      let ratingSum = 0;
      let fiveCount = 0;
      let minYear = Infinity;
      let maxYear = -Infinity;

      list.forEach((item) => {
        const yNum = parseInt(item.y, 10);
        if (!Number.isNaN(yNum) && yNum >= 1990 && yNum <= 2100) {
          yearSet.add(yNum);
          if (yNum < minYear) minYear = yNum;
          if (yNum > maxYear) maxYear = yNum;
          if (!yearBuckets[yNum]) yearBuckets[yNum] = { book: 0, movie: 0, game: 0 };
          yearBuckets[yNum][type] += 1;
        }

        const rNum = Math.round(parseFloat(item.r));
        if (rNum >= 1 && rNum <= 5) {
          ratedCount += 1;
          ratingSum += rNum;
          if (rNum === 5) fiveCount += 1;
        }
      });

      typeSummary[type] = {
        total: list.length,
        rated: ratedCount,
        unrated: list.length - ratedCount,
        avg: ratedCount ? ratingSum / ratedCount : 0,
        fivePct: ratedCount ? (fiveCount / ratedCount) * 100 : 0,
        minYear: minYear === Infinity ? null : minYear,
        maxYear: maxYear === -Infinity ? null : maxYear
      };
    });

    const allYearsSorted = Array.from(yearSet).sort((a, b) => a - b);
    const globalMinYear = allYearsSorted.length ? allYearsSorted[0] : new Date().getFullYear();
    const globalMaxYear = allYearsSorted.length ? allYearsSorted[allYearsSorted.length - 1] : globalMinYear;

    const years = [];
    for (let y = globalMinYear; y <= globalMaxYear; y++) {
      const b = yearBuckets[y] || { book: 0, movie: 0, game: 0 };
      years.push({
        year: y,
        book: b.book,
        movie: b.movie,
        game: b.game,
        total: b.book + b.movie + b.game
      });
    }

    const grandTotal = typeSummary.book.total + typeSummary.movie.total + typeSummary.game.total;
    const grandRated = typeSummary.book.rated + typeSummary.movie.rated + typeSummary.game.rated;
    const grandRatingSum =
      typeSummary.book.avg * typeSummary.book.rated +
      typeSummary.movie.avg * typeSummary.movie.rated +
      typeSummary.game.avg * typeSummary.game.rated;

    return {
      raw: byType,
      years,
      typeSummary,
      globalMinYear,
      globalMaxYear,
      grandTotal,
      grandRated,
      grandUnrated: grandTotal - grandRated,
      grandAvg: grandRated ? grandRatingSum / grandRated : 0
    };
  }

  function computeRatingSubset(agg, effectiveScope, filterYear) {
    const types = effectiveScope === 'all' ? ['movie', 'book', 'game'] : [effectiveScope];
    const buckets = { 5: { movie: 0, book: 0, game: 0 }, 4: { movie: 0, book: 0, game: 0 }, 3: { movie: 0, book: 0, game: 0 }, 2: { movie: 0, book: 0, game: 0 }, 1: { movie: 0, book: 0, game: 0 } };
    const perType = {
      movie: { total: 0, rated: 0, sum: 0, avg: 0 },
      book: { total: 0, rated: 0, sum: 0, avg: 0 },
      game: { total: 0, rated: 0, sum: 0, avg: 0 }
    };

    const yearStr = filterYear ? String(filterYear) : null;
    let total = 0;
    let rated = 0;
    let sum = 0;

    types.forEach((type) => {
      const list = agg.raw[type] || [];
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (yearStr && item.y !== yearStr) continue;
        total += 1;
        perType[type].total += 1;

        const rNum = Math.round(parseFloat(item.r));
        if (rNum >= 1 && rNum <= 5) {
          rated += 1;
          sum += rNum;
          perType[type].rated += 1;
          perType[type].sum += rNum;
          buckets[rNum][type] += 1;
        }
      }
      perType[type].avg = perType[type].rated ? perType[type].sum / perType[type].rated : 0;
    });

    const ratingRows = [5, 4, 3, 2, 1].map((star) => {
      const b = buckets[star];
      return {
        star,
        movie: b.movie,
        book: b.book,
        game: b.game,
        value: effectiveScope === 'all' ? b.movie + b.book + b.game : b[effectiveScope]
      };
    });

    const fiveCount = ratingRows[0].value;

    return {
      scope: effectiveScope,
      filterYear: filterYear || null,
      activeSeries: effectiveScope === 'all' ? SERIES : [SERIES_BY_KEY[effectiveScope]],
      total,
      rated,
      unrated: total - rated,
      avg: rated ? sum / rated : 0,
      fiveCount,
      fivePct: rated ? (fiveCount / rated) * 100 : 0,
      ratingRows,
      perType
    };
  }

  function getTrendStats(agg, scope) {
    const activeSeries = scope === 'all' ? SERIES : [SERIES_BY_KEY[scope]];

    let total = 0;
    let spanStart = agg.globalMinYear;
    let spanEnd = agg.globalMaxYear;

    if (scope === 'all') {
      total = agg.grandTotal;
    } else {
      const s = agg.typeSummary[scope];
      total = s.total;
      if (s.minYear && s.maxYear) {
        spanStart = s.minYear;
        spanEnd = s.maxYear;
      }
    }

    const yearRows = agg.years.map((row) => ({
      year: row.year,
      book: row.book,
      movie: row.movie,
      game: row.game,
      value: scope === 'all' ? row.total : row[scope],
      excluded: EXCLUDED_YEARS.has(row.year)
    }));

    const eligibleRows = yearRows.filter((r) => !r.excluded);
    const peakPool = eligibleRows.length ? eligibleRows : yearRows;
    let peakRow = peakPool[0] || { year: spanStart, value: 0 };
    peakPool.forEach((r) => {
      if (r.value > peakRow.value) peakRow = r;
    });

    let excludedTotal = 0;
    let excludedYearsCount = 0;
    yearRows.forEach((r) => {
      if (r.excluded && r.year >= spanStart && r.year <= spanEnd && r.value > 0) {
        excludedTotal += r.value;
        excludedYearsCount += 1;
      }
    });

    const spanYears = Math.max(1, spanEnd - spanStart + 1);
    const effectiveSpanYears = Math.max(1, spanYears - excludedYearsCount);
    const avgPerYear = Math.max(0, total - excludedTotal) / effectiveSpanYears;
    const overallRating = computeRatingSubset(agg, scope, null);

    return {
      scope,
      activeSeries,
      total,
      rated: overallRating.rated,
      unrated: overallRating.unrated,
      avg: overallRating.avg,
      fiveCount: overallRating.fiveCount,
      fivePct: overallRating.fivePct,
      spanStart,
      spanEnd,
      spanYears,
      effectiveSpanYears,
      excludedTotal,
      excludedYearsCount,
      avgPerYear,
      peakRow,
      yearRows
    };
  }

  function buildStarMeterSvg(avgScore) {
    const svg = svgEl('svg', {
      viewBox: '0 0 92 16',
      width: '92',
      height: '16',
      class: 'acgbm-stars-svg',
      'aria-hidden': 'true'
    });

    const starPath = 'M8 1.2l2.06 4.18 4.61.67-3.34 3.25.79 4.6L8 11.73 3.88 13.9l.79-4.6L1.33 6.05l4.61-.67z';
    const defs = svgEl('defs');
    const clipId = 'acgbm-star-clip-' + Math.random().toString(36).slice(2, 7);

    const bgGroup = svgEl('g', { fill: 'var(--acgbm-star-bg, #dcdad5)' });
    const fgGroup = svgEl('g', { fill: 'var(--ink-game)', 'clip-path': `url(#${clipId})` });

    for (let i = 0; i < 5; i++) {
      const tx = i * 19;
      bgGroup.appendChild(svgEl('path', { d: starPath, transform: `translate(${tx}, 0)` }));
      fgGroup.appendChild(svgEl('path', { d: starPath, transform: `translate(${tx}, 0)` }));
    }

    const fullStars = Math.floor(avgScore);
    const frac = Math.max(0, Math.min(1, avgScore - fullStars));
    const fillWidth = fullStars * 19 + frac * 16;

    const clip = svgEl('clipPath', { id: clipId });
    clip.appendChild(svgEl('rect', { x: 0, y: 0, width: fillWidth.toFixed(1), height: 16 }));
    defs.appendChild(clip);

    svg.appendChild(defs);
    svg.appendChild(bgGroup);
    svg.appendChild(fgGroup);
    return svg;
  }

  function buildTrendChart(stats, panelEl, readoutEl, state, callbacks) {
    const W = 700;
    const H = 228;
    const padL = 34;
    const padR = 12;
    const padT = 24;
    const padB = 28;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;

    const rows = stats.yearRows;
    const scale = niceScale(stats.peakRow.value);
    const yMax = scale.max || 1;
    const toY = (v) => padT + plotH - (v / yMax) * plotH;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'acgbm-trend-svg',
      role: 'img',
      'aria-label': `历年标记数量趋势图（${stats.spanStart} 至 ${stats.spanEnd} 年）`
    });

    // 1. 水平参考细线与 Y 轴刻度
    const gridGroup = svgEl('g', { class: 'acgbm-grid' });
    scale.ticks.forEach((tick) => {
      const y = toY(tick);
      const isBase = tick === 0;
      gridGroup.appendChild(svgEl('line', {
        x1: padL,
        y1: y.toFixed(1),
        x2: W - padR,
        y2: y.toFixed(1),
        stroke: isBase ? 'var(--acgbm-baseline, #b8b5af)' : 'var(--acgbm-grid, #e1dfdb)',
        'stroke-width': isBase ? '1' : '0.75',
        'stroke-dasharray': isBase ? null : '2 3'
      }));
      gridGroup.appendChild(svgEl('text', {
        x: padL - 7,
        y: y.toFixed(1),
        'text-anchor': 'end',
        'dominant-baseline': 'central',
        class: 'acgbm-axis-tick'
      }, tick));
    });
    svg.appendChild(gridGroup);

    // 2. 历年均值参考虚线
    const avgY = toY(stats.avgPerYear);
    if (stats.avgPerYear > 0 && avgY > padT + 8 && avgY < padT + plotH - 8) {
      const avgGroup = svgEl('g', { class: 'acgbm-avg-line' });
      avgGroup.appendChild(svgEl('line', {
        x1: padL,
        y1: avgY.toFixed(1),
        x2: W - padR,
        y2: avgY.toFixed(1),
        stroke: 'var(--acgbm-avg-stroke, #9a968f)',
        'stroke-width': '0.9',
        'stroke-dasharray': '3 3'
      }));
      avgGroup.appendChild(svgEl('text', {
        x: W - padR,
        y: (avgY - 5).toFixed(1),
        'text-anchor': 'end',
        class: 'acgbm-avg-label'
      }, `年均 ${stats.avgPerYear.toFixed(1)}`));
      svg.appendChild(avgGroup);
    }

    // 3. 逐年柱状图
    const slotW = plotW / Math.max(1, rows.length);
    const barW = Math.min(22, Math.max(8, slotW * 0.62));
    const barsGroup = svgEl('g', { class: 'acgbm-bars' });
    const axisGroup = svgEl('g', { class: 'acgbm-x-axis' });
    const colNodes = [];
    const labelNodes = [];

    const anchorSet = new Set();
    const excludedAnchorSet = new Set();
    rows.forEach((r, idx) => {
      if (r.excluded && r.value > 0) {
        anchorSet.add(idx);
        excludedAnchorSet.add(idx);
      }
    });
    rows.forEach((r, idx) => {
      if (idx === 0 || idx === rows.length - 1) {
        anchorSet.add(idx);
      } else if (
        r.year % 3 === 0 &&
        idx >= 2 &&
        idx <= rows.length - 3 &&
        !excludedAnchorSet.has(idx - 1) &&
        !excludedAnchorSet.has(idx + 1)
      ) {
        anchorSet.add(idx);
      }
    });

    rows.forEach((row, idx) => {
      const cx = padL + slotW * (idx + 0.5);
      const bx = cx - barW / 2;
      const isExcluded = Boolean(row.excluded && row.value > 0);

      const colG = svgEl('g', {
        class: isExcluded ? 'acgbm-bar-col is-excluded' : 'acgbm-bar-col',
        tabindex: '0',
        role: 'button',
        'aria-label': isExcluded
          ? `${row.year} 年共 ${row.value} 条（历史补标，不计入峰值与年均统计）`
          : `${row.year} 年共 ${row.value} 条`
      });

      // 全列命中背景置于柱段底层，确保各色柱段可精确识别点击的媒介类型
      colG.appendChild(svgEl('rect', {
        x: (cx - slotW / 2).toFixed(1),
        y: padT,
        width: slotW.toFixed(1),
        height: plotH + padB,
        fill: 'transparent',
        class: 'acgbm-col-hit'
      }));

      // 悬停 / 选中导轨
      colG.appendChild(svgEl('rect', {
        x: (cx - slotW / 2).toFixed(1),
        y: padT,
        width: slotW.toFixed(1),
        height: plotH,
        class: 'acgbm-col-bg'
      }));

      let barTopY = padT + plotH;

      if (isExcluded) {
        // 异常补标年份：统一中性灰柱；若超出常规坐标上限，用斜向截断缺口标识 off-scale 数值
        const yBot = padT + plotH;
        const fillGray = 'var(--acgbm-excluded-bar, #cfcbc3)';
        if (row.value > yMax) {
          const yTop = padT + 2;
          const x1 = bx;
          const x2 = bx + barW;
          const yMid = padT + 26;
          const halfGap = 1.8;
          const tilt = 2.5;
          const topD = `M ${x1.toFixed(1)} ${yTop.toFixed(1)} L ${x2.toFixed(1)} ${yTop.toFixed(1)} L ${x2.toFixed(1)} ${(yMid - halfGap - tilt).toFixed(1)} L ${x1.toFixed(1)} ${(yMid - halfGap + tilt).toFixed(1)} Z`;
          const botD = `M ${x1.toFixed(1)} ${(yMid + halfGap + tilt).toFixed(1)} L ${x2.toFixed(1)} ${(yMid + halfGap - tilt).toFixed(1)} L ${x2.toFixed(1)} ${yBot.toFixed(1)} L ${x1.toFixed(1)} ${yBot.toFixed(1)} Z`;
          colG.appendChild(svgEl('path', { d: topD, fill: fillGray, class: 'acgbm-bar-seg is-excluded' }));
          colG.appendChild(svgEl('path', { d: botD, fill: fillGray, class: 'acgbm-bar-seg is-excluded' }));
          barTopY = yTop;
        } else {
          const segH = Math.max(2, (row.value / yMax) * plotH);
          const segY = yBot - segH;
          colG.appendChild(svgEl('rect', {
            x: bx.toFixed(1),
            y: segY.toFixed(1),
            width: barW.toFixed(1),
            height: segH.toFixed(1),
            rx: '1',
            fill: fillGray,
            class: 'acgbm-bar-seg is-excluded'
          }));
          barTopY = segY;
        }
      } else {
        // 堆叠柱段（影 -> 书 -> 游）
        let currentBottom = padT + plotH;
        const segOrder = stats.scope === 'all' ? SERIES : stats.activeSeries;
        const activeSegs = segOrder.filter((s) => row[s.key] > 0);

        activeSegs.forEach((s, segIdx) => {
          const val = row[s.key];
          const rawH = (val / yMax) * plotH;
          const gap = segIdx > 0 && rawH >= 3 ? 1 : 0;
          const segH = Math.max(2, rawH - gap);
          const segY = currentBottom - gap - segH;

          colG.appendChild(svgEl('rect', {
            x: bx.toFixed(1),
            y: segY.toFixed(1),
            width: barW.toFixed(1),
            height: segH.toFixed(1),
            rx: segIdx === activeSegs.length - 1 ? '1' : '0',
            fill: s.color,
            'data-series': s.key,
            class: 'acgbm-bar-seg'
          }));
          currentBottom = segY;
        });

        barTopY = activeSegs.length ? currentBottom : padT + plotH;
      }

      const isPeak = !isExcluded && row.year === stats.peakRow.year && row.value > 0;

      if (row.value > 0) {
        colG.appendChild(svgEl('text', {
          x: cx.toFixed(1),
          y: Math.max(12, barTopY - 6).toFixed(1),
          'text-anchor': 'middle',
          class: isExcluded
            ? 'acgbm-bar-val is-excluded-val'
            : (isPeak ? 'acgbm-bar-val is-peak' : 'acgbm-bar-val')
        }, isExcluded ? `${row.value}*` : row.value));
      }

      barsGroup.appendChild(colG);
      colNodes.push(colG);

      const xLabelClasses = ['acgbm-x-label'];
      if (anchorSet.has(idx)) xLabelClasses.push('is-anchor');
      if (isExcluded) xLabelClasses.push('is-excluded-label');
      const xLabel = svgEl('text', {
        x: cx.toFixed(1),
        y: (padT + plotH + 17).toFixed(1),
        'text-anchor': 'middle',
        class: xLabelClasses.join(' ')
      }, isExcluded ? `${row.year}*` : row.year);
      axisGroup.appendChild(xLabel);
      labelNodes.push(xLabel);
    });

    svg.appendChild(barsGroup);
    svg.appendChild(axisGroup);

    let hoveredIdx = null;
    let hoveredSeries = null;

    function getDisplayState() {
      if (state.pinnedYear !== null) {
        const pIdx = rows.findIndex((r) => r.year === state.pinnedYear);
        if (pIdx >= 0) {
          return { idx: pIdx, series: state.pinnedSeries, pinned: true };
        }
      }
      return { idx: hoveredIdx, series: hoveredSeries, pinned: false };
    }

    function renderReadout() {
      const { idx, series, pinned } = getDisplayState();
      readoutEl.textContent = '';

      if (idx === null || !rows[idx]) {
        const hint = document.createElement('span');
        hint.className = 'acgbm-readout-hint';
        hint.textContent = '点击柱条锁定年份并同步下方筛选';
        readoutEl.appendChild(hint);
        return;
      }

      const row = rows[idx];
      const isExcludedRow = Boolean(row.excluded && row.value > 0);
      const yearSpan = document.createElement('strong');
      yearSpan.className = 'acgbm-readout-key';
      yearSpan.textContent = isExcludedRow ? `${row.year} 年*` : `${row.year} 年`;
      readoutEl.appendChild(yearSpan);

      if (stats.scope === 'all') {
        if (!row.value) {
          const empty = document.createElement('span');
          empty.className = 'acgbm-readout-detail';
          empty.textContent = '无标记记录';
          readoutEl.appendChild(empty);
        } else {
          const totalSpan = document.createElement('span');
          totalSpan.className = 'acgbm-readout-detail';
          totalSpan.textContent = `共 ${row.value}`;
          readoutEl.appendChild(totalSpan);

          // 全部模式下，各非零媒介均提供直接点选切换至该年+该媒介
          const chipsWrap = document.createElement('span');
          chipsWrap.className = 'acgbm-readout-chips';
          SERIES.forEach((s) => {
            const count = row[s.key];
            if (!count) return;
            const chip = document.createElement('button');
            chip.type = 'button';
            chip.className = 'acgbm-readout-chip' + (series === s.key ? ' is-focus' : '');
            chip.title = `查看 ${row.year} 年${s.full}明细`;
            chip.innerHTML = `<span class="acgbm-dot is-${s.key}" aria-hidden="true"></span>${s.label} ${count}`;
            chip.addEventListener('click', () => {
              callbacks.onSelectYear(row.year, s.key, false);
              callbacks.onJumpFilter({ type: s.key, year: String(row.year), rate: '', scroll: true });
            });
            chipsWrap.appendChild(chip);
          });
          readoutEl.appendChild(chipsWrap);
        }
      } else {
        const s = SERIES_BY_KEY[stats.scope];
        const detail = document.createElement('span');
        detail.className = 'acgbm-readout-detail';
        detail.textContent = `${s.full} ${row.value}`;
        readoutEl.appendChild(detail);
      }

      if (isExcludedRow) {
        const noteSpan = document.createElement('span');
        noteSpan.className = 'acgbm-readout-note';
        noteSpan.textContent = '历史补标 · 不计入峰值与年均';
        readoutEl.appendChild(noteSpan);
      }

      if (row.value > 0) {
        const explicitType = stats.scope !== 'all' ? stats.scope : series;
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'acgbm-readout-jump';
        jumpBtn.textContent = explicitType
          ? `查看${SERIES_BY_KEY[explicitType].full}明细 ↓`
          : '查看该年明细 ↓';
        jumpBtn.addEventListener('click', () => {
          callbacks.onSelectYear(row.year, stats.scope === 'all' ? series : null, false);
          callbacks.onJumpFilter({
            type: explicitType || '',
            year: String(row.year),
            rate: '',
            scroll: true
          });
        });
        readoutEl.appendChild(jumpBtn);
      }

      if (pinned) {
        const clearBtn = document.createElement('button');
        clearBtn.type = 'button';
        clearBtn.className = 'acgbm-readout-clear';
        clearBtn.setAttribute('aria-label', '取消年份筛选');
        clearBtn.title = '取消年份筛选';
        clearBtn.textContent = '×';
        clearBtn.addEventListener('click', () => {
          callbacks.onClearYear();
        });
        readoutEl.appendChild(clearBtn);
      }
    }

    function applyVisualState() {
      const { idx, series, pinned } = getDisplayState();
      barsGroup.classList.toggle('has-active', idx !== null);
      colNodes.forEach((node, i) => {
        const isCurrent = i === idx;
        node.classList.toggle('is-active', isCurrent);
        node.classList.toggle('is-pinned', isCurrent && pinned);
        node.querySelectorAll('.acgbm-bar-seg').forEach((seg) => {
          const segType = seg.getAttribute('data-series');
          const dimSeg = isCurrent && stats.scope === 'all' && series && segType !== series;
          seg.classList.toggle('is-seg-dimmed', Boolean(dimSeg));
        });
      });
      labelNodes.forEach((lbl, i) => {
        lbl.classList.toggle('is-active', i === idx);
        const nearActive = idx !== null && i !== idx && Math.abs(i - idx) === 1;
        lbl.classList.toggle('is-dimmed', nearActive);
      });
      renderReadout();
    }

    function extractSeriesFromEvent(e) {
      if (stats.scope !== 'all') return null;
      const seg = e.target && e.target.closest ? e.target.closest('.acgbm-bar-seg') : null;
      return seg ? seg.getAttribute('data-series') : null;
    }

    colNodes.forEach((col, idx) => {
      col.addEventListener('pointermove', (e) => {
        if (e.pointerType !== 'mouse' || state.pinnedYear !== null) return;
        const segType = extractSeriesFromEvent(e);
        if (hoveredIdx !== idx || hoveredSeries !== segType) {
          hoveredIdx = idx;
          hoveredSeries = segType;
          applyVisualState();
        }
      });

      col.addEventListener('focus', () => {
        if (state.pinnedYear !== null) return;
        hoveredIdx = idx;
        hoveredSeries = null;
        applyVisualState();
      });

      col.addEventListener('click', (e) => {
        const row = rows[idx];
        if (!row) return;
        const clickedSeries = extractSeriesFromEvent(e);
        const sameSelection = state.pinnedYear === row.year && state.pinnedSeries === clickedSeries;

        if (sameSelection) {
          callbacks.onClearYear();
        } else {
          callbacks.onSelectYear(row.year, clickedSeries, true);
        }
      });

      col.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const row = rows[idx];
          if (!row) return;
          if (state.pinnedYear === row.year) {
            callbacks.onClearYear();
          } else {
            callbacks.onSelectYear(row.year, null, true);
          }
        }
      });
    });

    (panelEl || svg).addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && state.pinnedYear === null) {
        hoveredIdx = null;
        hoveredSeries = null;
        applyVisualState();
      }
    });

    applyVisualState();
    return { svg, refresh: applyVisualState };
  }

  function buildRatingChart(ratingStats, panelEl, readoutEl, onJumpFilter) {
    const W = 430;
    const rowPitch = 28;
    const padT = 6;
    const H = padT * 2 + rowPitch * 5;
    const labelW = 34;
    const barX = labelW + 6;
    const barMaxW = 246;
    const countX = barX + barMaxW + 58;
    const pctX = W - 2;

    const rows = ratingStats.ratingRows;
    const maxCount = Math.max(1, ...rows.map((r) => r.value));
    const totalRated = ratingStats.rated;

    const svg = svgEl('svg', {
      viewBox: `0 0 ${W} ${H}`,
      class: 'acgbm-rating-svg',
      role: 'img',
      'aria-label': '五星至一星评分分布图'
    });

    const rowsGroup = svgEl('g', { class: 'acgbm-rating-rows' });
    const rowNodes = [];
    let pinnedIdx = null;

    rows.forEach((row, idx) => {
      const y = padT + idx * rowPitch;
      const barY = y + 7;
      const barH = 12;

      const rowG = svgEl('g', {
        class: 'acgbm-rating-row',
        tabindex: '0',
        role: 'button',
        'aria-label': `${STAR_NAMES[row.star]}：${row.value} 条，占 ${formatPct(row.value, totalRated)}`
      });

      rowG.appendChild(svgEl('rect', {
        x: 0,
        y: y + 1,
        width: W,
        height: rowPitch - 2,
        rx: '3',
        class: 'acgbm-rating-row-bg'
      }));

      const labelText = svgEl('text', {
        x: labelW - 2,
        y: barY + barH / 2,
        'text-anchor': 'end',
        'dominant-baseline': 'central',
        class: 'acgbm-star-label'
      });
      labelText.appendChild(svgEl('tspan', { class: 'acgbm-star-num' }, String(row.star)));
      labelText.appendChild(svgEl('tspan', { class: 'acgbm-star-glyph', dx: '1.5' }, '★'));
      rowG.appendChild(labelText);

      rowG.appendChild(svgEl('rect', {
        x: barX,
        y: barY,
        width: barMaxW,
        height: barH,
        rx: '1.5',
        fill: 'var(--acgbm-track, #e6e4df)'
      }));

      let cursorX = barX;
      const segOrder = ratingStats.scope === 'all' ? SERIES : ratingStats.activeSeries;
      const activeSegs = segOrder.filter((s) => row[s.key] > 0);
      activeSegs.forEach((s, segIdx) => {
        const val = row[s.key];
        const rawW = (val / maxCount) * barMaxW;
        const gap = segIdx > 0 && rawW >= 3 ? 1 : 0;
        const segW = Math.max(2, rawW - gap);
        rowG.appendChild(svgEl('rect', {
          x: (cursorX + gap).toFixed(1),
          y: barY,
          width: segW.toFixed(1),
          height: barH,
          rx: segIdx === activeSegs.length - 1 ? '1.5' : '0',
          fill: s.color
        }));
        cursorX += gap + segW;
      });

      rowG.appendChild(svgEl('text', {
        x: countX,
        y: barY + barH / 2,
        'text-anchor': 'end',
        'dominant-baseline': 'central',
        class: 'acgbm-rating-count'
      }, formatInt(row.value)));

      rowG.appendChild(svgEl('text', {
        x: pctX,
        y: barY + barH / 2,
        'text-anchor': 'end',
        'dominant-baseline': 'central',
        class: 'acgbm-rating-pct'
      }, formatPct(row.value, totalRated)));

      rowsGroup.appendChild(rowG);
      rowNodes.push(rowG);
    });

    svg.appendChild(rowsGroup);

    function renderReadout(idx) {
      readoutEl.textContent = '';
      if (idx === null || !rows[idx]) {
        const hint = document.createElement('span');
        hint.className = 'acgbm-readout-hint';
        hint.textContent = '点选星级筛选';
        readoutEl.appendChild(hint);
        return;
      }

      const row = rows[idx];
      const keySpan = document.createElement('strong');
      keySpan.className = 'acgbm-readout-key';
      keySpan.textContent = STAR_NAMES[row.star];
      readoutEl.appendChild(keySpan);

      const detail = document.createElement('span');
      detail.className = 'acgbm-readout-detail';
      if (ratingStats.scope === 'all') {
        detail.textContent = `影 ${row.movie} · 书 ${row.book} · 游 ${row.game}`;
      } else {
        detail.textContent = `${row.value} 条（${formatPct(row.value, totalRated)}）`;
      }
      readoutEl.appendChild(detail);

      if (row.value > 0 && onJumpFilter) {
        const jumpBtn = document.createElement('button');
        jumpBtn.type = 'button';
        jumpBtn.className = 'acgbm-readout-jump';
        jumpBtn.textContent = '筛选 ↓';
        jumpBtn.addEventListener('click', () => {
          onJumpFilter({
            type: ratingStats.scope !== 'all' ? ratingStats.scope : '',
            year: ratingStats.filterYear ? String(ratingStats.filterYear) : '',
            rate: String(row.star),
            scroll: true
          });
        });
        readoutEl.appendChild(jumpBtn);
      }
    }

    function setHighlight(idx) {
      rowsGroup.classList.toggle('has-active', idx !== null);
      rowNodes.forEach((n, i) => n.classList.toggle('is-active', i === idx));
      renderReadout(idx);
    }

    rowNodes.forEach((node, idx) => {
      node.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse' && pinnedIdx === null) {
          setHighlight(idx);
        }
      });
      node.addEventListener('focus', () => setHighlight(idx));
      node.addEventListener('click', () => {
        pinnedIdx = pinnedIdx === idx ? null : idx;
        setHighlight(pinnedIdx);
      });
      node.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          pinnedIdx = pinnedIdx === idx ? null : idx;
          setHighlight(pinnedIdx);
        }
      });
    });

    (panelEl || svg).addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'mouse' && pinnedIdx === null) {
        setHighlight(null);
      }
    });

    renderReadout(null);
    return svg;
  }

  function buildSummaryColumn(agg, ratingStats, currentScope, onSelectScope) {
    const col = document.createElement('div');
    col.className = 'acgbm-summary-panel';

    const avgBlock = document.createElement('div');
    avgBlock.className = 'acgbm-avg-block';

    const scopeLabel = ratingStats.scope === 'all' ? '综合' : SERIES_BY_KEY[ratingStats.scope].full;
    const avgTitle = document.createElement('div');
    avgTitle.className = 'acgbm-panel-label';
    avgTitle.textContent = ratingStats.filterYear
      ? `${ratingStats.filterYear} 年${scopeLabel}均分`
      : `${scopeLabel}均分`;

    const avgRow = document.createElement('div');
    avgRow.className = 'acgbm-avg-score-row';
    const scoreNum = document.createElement('span');
    scoreNum.className = 'acgbm-avg-num';
    scoreNum.textContent = ratingStats.avg ? ratingStats.avg.toFixed(2) : '—';
    const scoreMax = document.createElement('span');
    scoreMax.className = 'acgbm-avg-max';
    scoreMax.textContent = '/ 5.0';
    avgRow.appendChild(scoreNum);
    avgRow.appendChild(scoreMax);

    const starWrap = document.createElement('div');
    starWrap.className = 'acgbm-avg-stars';
    starWrap.appendChild(buildStarMeterSvg(ratingStats.avg));
    const fiveHint = document.createElement('span');
    fiveHint.className = 'acgbm-five-hint';
    fiveHint.textContent = `五星 ${ratingStats.fivePct.toFixed(1)}%`;
    starWrap.appendChild(fiveHint);

    avgBlock.appendChild(avgTitle);
    avgBlock.appendChild(avgRow);
    avgBlock.appendChild(starWrap);
    col.appendChild(avgBlock);

    const compareBlock = document.createElement('div');
    compareBlock.className = 'acgbm-compare-block';

    const compareTitle = document.createElement('div');
    compareTitle.className = 'acgbm-panel-label';
    compareTitle.textContent = '各媒介全期均分';
    compareBlock.appendChild(compareTitle);

    const sortedTypes = ['game', 'book', 'movie'].map((key) => ({
      series: SERIES_BY_KEY[key],
      info: agg.typeSummary[key]
    }));

    sortedTypes.forEach(({ series, info }) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'acgbm-compare-row' + (currentScope === series.key ? ' is-current' : '');
      btn.addEventListener('click', () => {
        onSelectScope(currentScope === series.key ? 'all' : series.key);
      });

      const name = document.createElement('span');
      name.className = 'acgbm-compare-name';
      name.innerHTML = `<span class="acgbm-dot is-${series.key}" aria-hidden="true"></span>${series.full}`;

      const meter = document.createElement('span');
      meter.className = 'acgbm-compare-meter';
      const pct = Math.max(0, Math.min(100, (info.avg / 5) * 100));
      const fill = document.createElement('span');
      fill.className = 'acgbm-compare-fill';
      fill.style.width = pct.toFixed(1) + '%';
      fill.style.backgroundColor = series.color;
      meter.appendChild(fill);

      const val = document.createElement('span');
      val.className = 'acgbm-compare-val';
      val.textContent = info.avg.toFixed(2);

      btn.appendChild(name);
      btn.appendChild(meter);
      btn.appendChild(val);
      compareBlock.appendChild(btn);
    });

    col.appendChild(compareBlock);
    return col;
  }

  function renderLowerSection(lowerGrid, agg, state, onSelectScope, onClearYear, onJumpFilter) {
    lowerGrid.textContent = '';

    const effectiveScope = state.scope !== 'all'
      ? state.scope
      : (state.pinnedSeries || 'all');
    const ratingStats = computeRatingSubset(agg, effectiveScope, state.pinnedYear);

    const ratingPanel = document.createElement('div');
    ratingPanel.className = 'acgbm-panel acgbm-rating-panel';

    const ratingHead = document.createElement('div');
    ratingHead.className = 'acgbm-panel-head';

    const ratingTitleWrap = document.createElement('div');
    ratingTitleWrap.className = 'acgbm-panel-title-wrap';

    const ratingTitle = document.createElement('span');
    ratingTitle.className = 'acgbm-panel-label';
    ratingTitle.textContent = '评分分布';
    ratingTitleWrap.appendChild(ratingTitle);

    if (state.pinnedYear !== null) {
      const badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'acgbm-filter-pill';
      const suffix = state.scope === 'all' && state.pinnedSeries
        ? ` · ${SERIES_BY_KEY[state.pinnedSeries].full}`
        : '';
      badge.textContent = `${state.pinnedYear} 年${suffix} ×`;
      badge.title = '返回全部年份统计';
      badge.addEventListener('click', onClearYear);
      ratingTitleWrap.appendChild(badge);
    }

    const ratingReadout = document.createElement('div');
    ratingReadout.className = 'acgbm-readout';
    ratingReadout.setAttribute('aria-live', 'polite');

    ratingHead.appendChild(ratingTitleWrap);
    ratingHead.appendChild(ratingReadout);
    ratingPanel.appendChild(ratingHead);
    ratingPanel.appendChild(buildRatingChart(ratingStats, ratingPanel, ratingReadout, onJumpFilter));

    const note = document.createElement('div');
    note.className = 'acgbm-panel-note';
    if (ratingStats.total === 0) {
      note.textContent = '该年份暂无记录';
    } else if (ratingStats.unrated > 0) {
      note.textContent = `有效评分 ${formatInt(ratingStats.rated)} 条 · 另有 ${ratingStats.unrated} 条未评分`;
    } else {
      note.textContent = `全部 ${formatInt(ratingStats.rated)} 条均有评分`;
    }
    ratingPanel.appendChild(note);

    lowerGrid.appendChild(ratingPanel);
    lowerGrid.appendChild(buildSummaryColumn(agg, ratingStats, state.scope, onSelectScope));
  }

  function renderDashboard(section, bodyEl, drawerWrap, agg, state, onSelectScope, onJumpFilter) {
    const trendStats = getTrendStats(agg, state.scope);
    bodyEl.textContent = '';

    // 1. 上层主卡：顶部 KPI 指标带 + 压口展开/收起按钮
    const kpiStrip = document.createElement('div');
    kpiStrip.className = 'acgbm-kpi-strip';

    const hasExcluded = trendStats.excludedTotal > 0;

    const kpis = [
      {
        label: state.scope === 'all' ? '总标记' : `${SERIES_BY_KEY[state.scope].full}总计`,
        value: formatInt(trendStats.total),
        sub: `${trendStats.spanStart}–${trendStats.spanEnd} · ${trendStats.spanYears} 年`
      },
      {
        label: hasExcluded ? '年均记录*' : '年均记录',
        value: trendStats.avgPerYear.toFixed(1),
        sub: state.scope === 'all'
          ? `影 ${formatInt(agg.typeSummary.movie.total)} · 书 ${formatInt(agg.typeSummary.book.total)} · 游 ${formatInt(agg.typeSummary.game.total)}`
          : (hasExcluded ? `跨度 ${trendStats.spanYears} 年 · 计 ${trendStats.effectiveSpanYears} 年` : `跨度 ${trendStats.spanYears} 年`)
      },
      {
        label: hasExcluded ? '峰值年份*' : '峰值年份',
        value: String(trendStats.peakRow.year),
        sub: `当年 ${formatInt(trendStats.peakRow.value)} 条`
      },
      {
        label: '五星占比',
        value: `${trendStats.fivePct.toFixed(1)}%`,
        sub: `五星 ${formatInt(trendStats.fiveCount)} / 均分 ${trendStats.avg.toFixed(2)}`
      }
    ];

    kpis.forEach((k) => {
      const item = document.createElement('div');
      item.className = 'acgbm-kpi-item';
      const labelTitle = (hasExcluded && k.label.endsWith('*'))
        ? ' title="2009 年为刚使用豆瓣时一次性补标的历史条目，不计入峰值与年均统计"'
        : '';
      item.innerHTML =
        `<div class="acgbm-kpi-label"${labelTitle}>${k.label}</div>` +
        `<div class="acgbm-kpi-value">${k.value}</div>` +
        `<div class="acgbm-kpi-sub">${k.sub}</div>`;
      kpiStrip.appendChild(item);
    });
    bodyEl.appendChild(kpiStrip);

    // 1b. 上层主卡底边触发栏（控制下方微缩进内抽副卡）
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'acgbm-details-toggle';
    toggleBtn.setAttribute('aria-expanded', String(state.detailsOpen));
    toggleBtn.setAttribute('aria-controls', drawerWrap.id);
    toggleBtn.innerHTML =
      '<svg class="acgbm-details-chevron" viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">' +
        '<path fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" d="M2.5 4.25L6 7.75l3.5-3.5"/>' +
      '</svg>' +
      '<span class="acgbm-details-label acgbm-details-label-closed">展开详细统计</span>' +
      '<span class="acgbm-details-label acgbm-details-label-open">收起详细统计</span>' +
      '<span class="acgbm-details-hint" aria-hidden="true">· 历年趋势与评分分布</span>';
    toggleBtn.addEventListener('click', () => {
      state.detailsOpen = !state.detailsOpen;
      section.classList.toggle('is-drawer-open', state.detailsOpen);
      toggleBtn.setAttribute('aria-expanded', String(state.detailsOpen));
      drawerWrap.classList.toggle('is-open', state.detailsOpen);
      drawerWrap.inert = !state.detailsOpen;
    });
    bodyEl.appendChild(toggleBtn);

    // 2. 下层内抽副卡（独立缩进纸卡，从主卡底边滑出）
    let clipEl = drawerWrap.querySelector('.acgbm-drawer-clip');
    let drawerCard = drawerWrap.querySelector('.acgbm-drawer-card');
    if (!clipEl || !drawerCard) {
      drawerWrap.textContent = '';
      clipEl = document.createElement('div');
      clipEl.className = 'acgbm-drawer-clip';
      drawerCard = document.createElement('div');
      drawerCard.className = 'acgbm-drawer-card';
      clipEl.appendChild(drawerCard);
      drawerWrap.appendChild(clipEl);
    }
    drawerCard.textContent = '';

    section.classList.toggle('is-drawer-open', state.detailsOpen);
    drawerWrap.classList.toggle('is-open', state.detailsOpen);
    drawerWrap.inert = !state.detailsOpen;

    // 2a. 历年趋势图区 + 下半评分分布区联动
    const trendPanel = document.createElement('div');
    trendPanel.className = 'acgbm-panel acgbm-trend-panel';

    const trendHead = document.createElement('div');
    trendHead.className = 'acgbm-panel-head';

    const trendLeft = document.createElement('div');
    trendLeft.className = 'acgbm-panel-title-wrap';
    const trendTitle = document.createElement('span');
    trendTitle.className = 'acgbm-panel-label';
    trendTitle.textContent = '历年数量趋势';
    trendLeft.appendChild(trendTitle);

    if (state.scope === 'all') {
      const legend = document.createElement('span');
      legend.className = 'acgbm-inline-legend';
      SERIES.forEach((s) => {
        const span = document.createElement('span');
        span.className = 'acgbm-legend-item';
        span.innerHTML = `<span class="acgbm-dot is-${s.key}" aria-hidden="true"></span>${s.label}`;
        legend.appendChild(span);
      });
      trendLeft.appendChild(legend);
    }

    const trendReadout = document.createElement('div');
    trendReadout.className = 'acgbm-readout';
    trendReadout.setAttribute('aria-live', 'polite');

    trendHead.appendChild(trendLeft);
    trendHead.appendChild(trendReadout);
    trendPanel.appendChild(trendHead);

    const lowerGrid = document.createElement('div');
    lowerGrid.className = 'acgbm-lower-grid';

    let trendChartApi = null;

    function handleClearYear() {
      state.pinnedYear = null;
      state.pinnedSeries = null;
      if (trendChartApi) trendChartApi.refresh();
      renderLowerSection(lowerGrid, agg, state, onSelectScope, handleClearYear, onJumpFilter);
    }

    function handleSelectYear(year, seriesKey, syncListSilently) {
      state.pinnedYear = year;
      state.pinnedSeries = state.scope === 'all' ? (seriesKey || null) : null;
      if (trendChartApi) trendChartApi.refresh();
      renderLowerSection(lowerGrid, agg, state, onSelectScope, handleClearYear, onJumpFilter);

      if (syncListSilently && onJumpFilter) {
        const row = trendStats.yearRows.find((r) => r.year === year);
        if (row && row.value > 0) {
          const explicitType = state.scope !== 'all' ? state.scope : state.pinnedSeries;
          onJumpFilter({
            type: explicitType || '',
            year: String(year),
            rate: '',
            scroll: false
          });
        }
      }
    }

    trendChartApi = buildTrendChart(trendStats, trendPanel, trendReadout, state, {
      onSelectYear: handleSelectYear,
      onClearYear: handleClearYear,
      onJumpFilter
    });

    trendPanel.appendChild(trendChartApi.svg);
    if (hasExcluded) {
      const trendNote = document.createElement('div');
      trendNote.className = 'acgbm-panel-note acgbm-trend-note';
      trendNote.textContent = `* 2009 年为刚使用豆瓣时一次性标注了太多历史条目（共 ${formatInt(trendStats.excludedTotal)} 条），故标灰且不计入峰值与年均统计。`;
      trendPanel.appendChild(trendNote);
    }
    drawerCard.appendChild(trendPanel);

    renderLowerSection(lowerGrid, agg, state, onSelectScope, handleClearYear, onJumpFilter);
    drawerCard.appendChild(lowerGrid);

    const cardFoot = document.createElement('div');
    cardFoot.className = 'acgbm-card-foot';
    const footTag = state.scope === 'all'
      ? 'DOUBAN CATALOG'
      : `DOUBAN · ${state.scope.toUpperCase()}`;
    cardFoot.innerHTML =
      `<span>${footTag} · ${trendStats.spanStart}–${trendStats.spanEnd}</span>` +
      `<span>${formatInt(trendStats.total)} ENTRIES</span>`;
    drawerCard.appendChild(cardFoot);
  }

  async function initAcgbmStats() {
    const section = document.getElementById('acgbm-stats');
    const bodyEl = document.getElementById('acgbm-stats-body');
    const subEl = document.getElementById('acgbm-stats-sub');
    if (!section || !bodyEl) return;

    const fetcher = window.ACGBMData && window.ACGBMData.fetchTypeData;
    const applyFilter = window.ACGBMData && window.ACGBMData.applyFilter;
    if (typeof fetcher !== 'function') return;

    try {
      const [book, movie, game] = await Promise.all([
        fetcher('book'),
        fetcher('movie'),
        fetcher('game')
      ]);

      const agg = aggregateData({ book, movie, game });
      if (subEl) {
        subEl.textContent = `${agg.globalMinYear}–${agg.globalMaxYear} · 共 ${formatInt(agg.grandTotal)} 条豆瓣标记`;
      }

      let drawerWrap = document.getElementById('acgbm-stats-drawer');
      if (!drawerWrap) {
        drawerWrap = document.createElement('div');
        drawerWrap.id = 'acgbm-stats-drawer';
        drawerWrap.className = 'acgbm-drawer-wrap';
        drawerWrap.inert = true;
        section.appendChild(drawerWrap);
      }

      const tabs = Array.from(section.querySelectorAll('.acgbm-tab'));
      const state = {
        scope: 'all',
        pinnedYear: null,
        pinnedSeries: null,
        detailsOpen: false
      };

      function selectScope(scope) {
        if (!['all', 'book', 'movie', 'game'].includes(scope)) return;
        state.scope = scope;
        state.pinnedYear = null;
        state.pinnedSeries = null;
        tabs.forEach((btn) => {
          const active = btn.dataset.scope === scope;
          btn.classList.toggle('is-active', active);
          btn.setAttribute('aria-selected', String(active));
        });
        renderDashboard(section, bodyEl, drawerWrap, agg, state, selectScope, applyFilter);
      }

      tabs.forEach((btn) => {
        btn.addEventListener('click', () => {
          selectScope(btn.dataset.scope || 'all');
        });
      });

      renderDashboard(section, bodyEl, drawerWrap, agg, state, selectScope, applyFilter);
    } catch (err) {
      console.error('Failed to render ACGBM stats:', err);
      bodyEl.innerHTML = '<div class="acgbm-stats-loading">统计数据加载失败，请刷新重试。</div>';
    }
  }

  window.initAcgbmStats = initAcgbmStats;
})();
