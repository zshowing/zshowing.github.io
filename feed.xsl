<?xml version="1.0" encoding="utf-8"?>
<xsl:stylesheet version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>

  <xsl:template name="format-iso-date">
    <xsl:param name="rfc-date"/>
    <xsl:variable name="day" select="substring($rfc-date, 6, 2)"/>
    <xsl:variable name="mon-str" select="substring($rfc-date, 9, 3)"/>
    <xsl:variable name="year" select="substring($rfc-date, 13, 4)"/>
    <xsl:variable name="mon">
      <xsl:choose>
        <xsl:when test="$mon-str = 'Jan'">01</xsl:when>
        <xsl:when test="$mon-str = 'Feb'">02</xsl:when>
        <xsl:when test="$mon-str = 'Mar'">03</xsl:when>
        <xsl:when test="$mon-str = 'Apr'">04</xsl:when>
        <xsl:when test="$mon-str = 'May'">05</xsl:when>
        <xsl:when test="$mon-str = 'Jun'">06</xsl:when>
        <xsl:when test="$mon-str = 'Jul'">07</xsl:when>
        <xsl:when test="$mon-str = 'Aug'">08</xsl:when>
        <xsl:when test="$mon-str = 'Sep'">09</xsl:when>
        <xsl:when test="$mon-str = 'Oct'">10</xsl:when>
        <xsl:when test="$mon-str = 'Nov'">11</xsl:when>
        <xsl:when test="$mon-str = 'Dec'">12</xsl:when>
        <xsl:otherwise>00</xsl:otherwise>
      </xsl:choose>
    </xsl:variable>
    <xsl:value-of select="concat($year, '-', $mon, '-', $day)"/>
  </xsl:template>

  <xsl:template match="/">
    <html lang="zh-CN">
      <head>
        <meta charset="utf-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS 订阅源</title>
        <link rel="icon" href="/favicon.ico" sizes="any"/>
        <script><![CDATA[
          (function() {
            try {
              var saved = localStorage.getItem('theme');
              var dark = saved ? saved === 'dark' : (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
              document.documentElement.dataset.theme = dark ? 'dark' : 'light';
            } catch (e) {}
          })();
        ]]></script>
        <style><![CDATA[
          @font-face {
            font-family: "Solway";
            font-style: normal;
            font-weight: 400;
            src: url(/assets/font/Solway-Regular-subset.woff2) format("woff2");
            unicode-range: U+0020-007E, U+00A9, U+00B7, U+2013-2014, U+2018-2019, U+201C-201D, U+2022, U+2026;
            size-adjust: 98%;
            font-display: swap;
          }

          :root {
            --bg: #f3f3f3;
            --surface: #faf9f7;
            --surface-hover: #f0ede7;
            --text: #2b2926;
            --muted: #77726a;
            --subtle: #969088;
            --border: #e2dfd8;
            --accent: #d24936;
            --accent-soft: rgba(210, 73, 54, 0.08);
          }

          @media (prefers-color-scheme: dark) {
            html:not([data-theme="light"]) {
              color-scheme: dark;
              --bg: #191817;
              --surface: #22201e;
              --surface-hover: #2a2724;
              --text: #e2ded6;
              --muted: #a29d95;
              --subtle: #7f7a72;
              --border: #33302c;
              --accent: #e06452;
              --accent-soft: rgba(224, 100, 82, 0.14);
            }
          }

          html[data-theme="dark"] {
            color-scheme: dark;
            --bg: #191817;
            --surface: #22201e;
            --surface-hover: #2a2724;
            --text: #e2ded6;
            --muted: #a29d95;
            --subtle: #7f7a72;
            --border: #33302c;
            --accent: #e06452;
            --accent-soft: rgba(224, 100, 82, 0.14);
          }

          * {
            box-sizing: border-box;
          }

          body {
            margin: 0;
            background-color: var(--bg);
            color: var(--text);
            font-family: 'Lato', "PingFang SC", "Microsoft YaHei", -apple-system, BlinkMacSystemFont, sans-serif;
            line-height: 1.7;
            -webkit-font-smoothing: antialiased;
          }

          .rss-wrap {
            max-width: 720px;
            margin: 0 auto;
            padding: 44px 24px 64px;
          }

          .rss-topbar {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 12px;
            margin-bottom: 32px;
          }

          .rss-brand {
            display: inline-flex;
            align-items: center;
            gap: 10px;
            color: var(--text);
            text-decoration: none;
            font-family: 'American Typewriter', 'Solway', Georgia, serif;
            font-size: 16px;
          }

          .rss-brand img {
            width: 34px;
            height: 34px;
            display: block;
          }

          .rss-back-links {
            display: inline-flex;
            align-items: center;
            gap: 16px;
            font-size: 13.5px;
          }

          .rss-back-links a {
            color: var(--muted);
            text-decoration: none;
            border-bottom: 1px solid transparent;
            padding-bottom: 2px;
            transition: color 0.16s ease, border-color 0.16s ease;
          }

          .rss-back-links a:hover {
            color: var(--accent);
            border-bottom-color: var(--accent);
          }

          .rss-card {
            background-color: var(--surface);
            border: 1px solid var(--border);
            border-left: 3px solid var(--accent);
            border-radius: 0 12px 12px 0;
            padding: 22px 24px;
            margin-bottom: 36px;
          }

          .rss-kicker {
            display: inline-flex;
            align-items: center;
            gap: 7px;
            font-family: 'American Typewriter', 'Solway', Georgia, serif;
            font-size: 12px;
            letter-spacing: 0.1em;
            color: var(--accent);
            margin-bottom: 8px;
          }

          .rss-card h1 {
            margin: 0 0 8px;
            font-size: 22px;
            font-weight: 600;
            line-height: 1.35;
          }

          .rss-intro {
            margin: 0 0 18px;
            font-size: 14.5px;
            color: var(--muted);
          }

          .rss-url-row {
            display: flex;
            align-items: stretch;
            gap: 8px;
          }

          .rss-url-box {
            flex: 1;
            min-width: 0;
            padding: 9px 12px;
            border: 1px solid var(--border);
            border-radius: 8px;
            background-color: var(--bg);
            color: var(--text);
            font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
            font-size: 13px;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            user-select: all;
          }

          .rss-copy-btn {
            appearance: none;
            border: 1px solid var(--accent);
            border-radius: 8px;
            background-color: var(--accent);
            color: #fff;
            font-family: inherit;
            font-size: 13.5px;
            font-weight: 600;
            padding: 0 16px;
            cursor: pointer;
            white-space: nowrap;
            transition: opacity 0.16s ease, transform 0.14s ease;
          }

          .rss-copy-btn:hover {
            opacity: 0.9;
          }

          .rss-copy-btn:active {
            transform: scale(0.97);
          }

          .rss-note {
            margin: 12px 0 0;
            font-size: 12.5px;
            color: var(--subtle);
          }

          .rss-list-head {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 12px;
            padding-bottom: 10px;
            margin-bottom: 12px;
            border-bottom: 1px solid var(--border);
          }

          .rss-list-head h2 {
            margin: 0;
            font-size: 15px;
            font-weight: 600;
            display: inline-flex;
            align-items: center;
            gap: 6px;
          }

          .rss-list-head h2::before {
            content: "▌";
            color: var(--accent);
          }

          .rss-list-meta {
            font-family: 'American Typewriter', 'Solway', Georgia, serif;
            font-size: 12px;
            color: var(--subtle);
          }

          .rss-list {
            list-style: none;
            margin: 0;
            padding: 0;
          }

          .rss-item {
            border-bottom: 1px solid var(--border);
          }

          .rss-item:last-child {
            border-bottom: none;
          }

          .rss-item-link {
            display: block;
            padding: 13px 12px;
            margin: 0 -12px;
            border-radius: 9px;
            text-decoration: none;
            color: inherit;
            transition: background-color 0.16s ease;
          }

          .rss-item-link:hover {
            background-color: var(--surface-hover);
          }

          .rss-item-top {
            display: flex;
            align-items: baseline;
            justify-content: space-between;
            gap: 14px;
          }

          .rss-item-title {
            font-size: 15.5px;
            font-weight: 500;
            color: var(--text);
            transition: color 0.16s ease;
          }

          .rss-item-link:hover .rss-item-title {
            color: var(--accent);
          }

          .rss-item-date {
            font-family: 'American Typewriter', 'Solway', Georgia, serif;
            font-variant-numeric: tabular-nums;
            font-size: 12.5px;
            color: var(--subtle);
            white-space: nowrap;
            flex-shrink: 0;
          }

          .rss-tags {
            display: flex;
            flex-wrap: wrap;
            gap: 6px;
            margin-top: 6px;
          }

          .rss-tag {
            font-size: 11.5px;
            color: var(--muted);
            background-color: var(--accent-soft);
            padding: 1px 7px;
            border-radius: 999px;
          }

          .rss-footer {
            margin-top: 38px;
            padding-top: 18px;
            border-top: 1px solid var(--border);
            text-align: center;
            font-size: 12.5px;
            color: var(--subtle);
          }

          .rss-footer a {
            color: var(--muted);
            text-decoration: none;
          }

          .rss-footer a:hover {
            color: var(--accent);
          }

          @media only screen and (max-width: 600px) {
            .rss-wrap {
              padding: 28px 16px 48px;
            }

            .rss-card {
              padding: 18px 16px;
            }

            .rss-url-row {
              flex-direction: column;
            }

            .rss-copy-btn {
              padding: 9px 14px;
            }

            .rss-item-top {
              flex-direction: column;
              gap: 3px;
            }
          }
        ]]></style>
      </head>
      <body>
        <div class="rss-wrap">
          <header class="rss-topbar">
            <a class="rss-brand" href="/">
              <img src="/assets/logo.png" alt=""/>
              <span><xsl:value-of select="/rss/channel/title"/></span>
            </a>
            <nav class="rss-back-links" aria-label="返回站点">
              <a href="/blog/">日志列表</a>
              <a href="/">返回首页</a>
            </nav>
          </header>

          <section class="rss-card">
            <div class="rss-kicker">
              <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
                <circle cx="6.2" cy="17.8" r="2.2" fill="currentColor"/>
                <path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" d="M4.2 10.6a9.2 9.2 0 0 1 9.2 9.2M4.2 4.2a15.6 15.6 0 0 1 15.6 15.6"/>
              </svg>
              <span>RSS 2.0 FEED</span>
            </div>
            <h1>订阅 <xsl:value-of select="/rss/channel/title"/> 的全文日志</h1>
            <p class="rss-intro">
              这是一份标准的 RSS 全文订阅源，支持 NetNewsWire、Reeder、Follow、Inoreader、Feedly 等任意阅读器。复制下方链接粘贴到阅读器中，即可在没有算法和信息流打扰的地方及时收到更新。
            </p>
            <div class="rss-url-row">
              <div class="rss-url-box" id="rss-feed-url"><xsl:value-of select="/rss/channel/atom:link/@href"/></div>
              <button type="button" class="rss-copy-btn" id="rss-copy-btn">复制订阅地址</button>
            </div>
            <p class="rss-note">
              最近更新于
              <xsl:call-template name="format-iso-date">
                <xsl:with-param name="rfc-date" select="/rss/channel/lastBuildDate"/>
              </xsl:call-template>
              · 本源包含最近 <xsl:value-of select="count(/rss/channel/item)"/> 篇全文日志
            </p>
          </section>

          <section aria-label="最近日志预览">
            <div class="rss-list-head">
              <h2>最近日志</h2>
              <span class="rss-list-meta">LATEST <xsl:value-of select="count(/rss/channel/item)"/> POSTS</span>
            </div>
            <ul class="rss-list">
              <xsl:for-each select="/rss/channel/item">
                <li class="rss-item">
                  <a class="rss-item-link">
                    <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                    <div class="rss-item-top">
                      <span class="rss-item-title"><xsl:value-of select="title"/></span>
                      <span class="rss-item-date">
                        <xsl:call-template name="format-iso-date">
                          <xsl:with-param name="rfc-date" select="pubDate"/>
                        </xsl:call-template>
                      </span>
                    </div>
                    <xsl:if test="category">
                      <div class="rss-tags">
                        <xsl:for-each select="category">
                          <span class="rss-tag"><xsl:value-of select="."/></span>
                        </xsl:for-each>
                      </div>
                    </xsl:if>
                  </a>
                </li>
              </xsl:for-each>
            </ul>
          </section>

          <footer class="rss-footer">
            由 XSLT 渲染的纯标准 RSS XML · <a href="/colophon/">查看本站版记</a>
          </footer>
        </div>

        <script><![CDATA[
          (function() {
            var btn = document.getElementById('rss-copy-btn');
            var urlEl = document.getElementById('rss-feed-url');
            if (!btn || !urlEl) return;
            var timer = null;
            function showDone() {
              clearTimeout(timer);
              btn.textContent = '已复制 ✓';
              timer = setTimeout(function() {
                btn.textContent = '复制订阅地址';
              }, 1800);
            }
            btn.addEventListener('click', function() {
              var text = (urlEl.textContent || '').trim();
              if (!text) return;
              if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                navigator.clipboard.writeText(text).then(showDone).catch(function() {
                  window.prompt('请手动复制订阅地址：', text);
                });
              } else {
                var ta = document.createElement('textarea');
                ta.value = text;
                ta.style.position = 'fixed';
                ta.style.opacity = '0';
                document.body.appendChild(ta);
                ta.select();
                try {
                  document.execCommand('copy');
                  showDone();
                } catch (e) {
                  window.prompt('请手动复制订阅地址：', text);
                }
                document.body.removeChild(ta);
              }
            });
          })();
        ]]></script>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
