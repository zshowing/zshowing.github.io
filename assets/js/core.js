---
layout: null
---
{% assign stat_thoughts = site.pages | where: "layout", "thought" %}
{% assign stat_total_chars = 0 %}
{% for post in site.posts %}
  {% assign post_chars = post.content | markdownify | strip_html | normalize_whitespace | remove: ' ' | size %}
  {% assign stat_total_chars = stat_total_chars | plus: post_chars %}
{% endfor %}
{% for thought in stat_thoughts %}
  {% assign thought_chars = thought.content | markdownify | strip_html | normalize_whitespace | remove: ' ' | size %}
  {% assign stat_total_chars = stat_total_chars | plus: thought_chars %}
{% endfor %}
{% assign chars_str = stat_total_chars | append: '' %}
{% assign chars_len = chars_str | size %}
{% assign chars_formatted = '' %}
{% for i in (1..chars_len) %}
  {% assign idx = chars_len | minus: i %}
  {% assign digit = chars_str | slice: idx, 1 %}
  {% assign chars_formatted = digit | append: chars_formatted %}
  {% assign mod3 = i | modulo: 3 %}
  {% if mod3 == 0 and i < chars_len %}
    {% assign chars_formatted = ',' | append: chars_formatted %}
  {% endif %}
{% endfor %}
{% include js/utils.js %}
{% include js/theme.js %}
{% include js/nav-menu.js %}
{% include js/search-loader.js %}
(function() {
  'use strict';
  function applyCount() {
    var el = document.getElementById('footer-char-count');
    if (el) el.textContent = {{ chars_formatted | jsonify }};
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', applyCount, { once: true });
  } else {
    applyCount();
  }
})();
