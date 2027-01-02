---
layout: default
title: 主页
---

<details class="home-fold" id="home-fold-about" open>
<summary class="home-fold-summary">
  <h2 class="home-fold-title">关于我</h2>
  <span class="home-fold-teaser">Jon (Showing) · 程序员、摄影与设计爱好者</span>
  <span class="home-fold-action" aria-hidden="true">
    <span class="home-fold-label-open">收起</span>
    <span class="home-fold-label-closed">展开</span>
    <svg class="home-fold-chevron" viewBox="0 0 16 16" width="13" height="13" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M3.5 6l4.5 4.5L12.5 6"/></svg>
  </span>
</summary>
<div class="home-fold-body" markdown="1">

常用网名Jon (Showing)，燕京人士，沪上求学，现在仍暂居于京。<br>
程序员，摄影和设计爱好者，互联网原住民，世界观察者。

**职业生涯**的大半时间在开发旅行相关app的公司TouchChina工作，最终负责[从零搭架构重写了地铁通这款app](/blog/2016/09/21/the-rewrite-of-ChinaMetro-V4-0)。

作为**设计爱好者**，最完整的经历是有幸全程负责了[人大附中2005届毕业十年聚会的设计工作](/project/rdfzer-10-years-reunion/)。<br>
作为**摄影爱好者**，在这些年的旅行当中积攒了一些照片，上面是精选出来的一部分，可以移步[「精选集」](/photo/Selected/)页面完整欣赏列表，或者单独的[「摄影」](/photo/)页观赏更多照片。

**观察这个世界**运行的本质并发出评论也是我的爱好，因此我保持了在社交平台上发布日志和状态的习惯，它从最早的MSN Space、博客大巴、公众号、新浪微博、豆瓣延续到现在的个人网站和长毛象（Mastodon）。所以除了[「日志」](/blog/)页面，这里也特地开辟了一个[「日常想法」](/thought/)页面，收集了近几年发布的一些状态。

我十分确信，能带给我欢乐和成就感的事情是**创造**，我也一直在试图以此为目标构建适合自己的理想生活方式。它是什么样子我至今仍未摸透，我希望至少每年会离它更近一点。<br>
[「项目」](/project/)页里面总结了我近些年零零碎碎的一些闯作。

同时，我相信真正能持续的感情只能来源于互相欣赏和相处愉快，而不来源于其他一切「硬指标」。因此，我仍在以这个标准[寻找伴侣中](/thought/2021vol01/#旅行者一号代发刊词)。

</div>
</details>

<details class="home-fold" id="home-fold-site" open>
<summary class="home-fold-summary">
  <h2 class="home-fold-title">有关本站</h2>
  <span class="home-fold-teaser">实体明信片灵感与网络上的「家」</span>
  <span class="home-fold-action" aria-hidden="true">
    <span class="home-fold-label-open">收起</span>
    <span class="home-fold-label-closed">展开</span>
    <svg class="home-fold-chevron" viewBox="0 0 16 16" width="13" height="13" focusable="false"><path fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" d="M3.5 6l4.5 4.5L12.5 6"/></svg>
  </span>
</summary>
<div class="home-fold-body" markdown="1">

「想要在网络上开辟一块真正属于自己的地方」，这个执念始于何时已经不可考。我只知道它伴随了我太长时间，以至于这两年身体开始变差后，它是我能想到的「如果很快就要死的话一定要完成的事情」里排在最前面的。

在本站之前，我在Bluehost上面花了好几年的钱租服务器，但一直没时间和精力真正动手写，硬盘里只有一个半成品，和一些设计文稿（我戏称这些钱是「给自己留个念想」）；最后还是在Github Pages基于Hexo+Next主题这些现成的东西上搭建了一个博客，运行了好几年。<br>
直到2022年9月，机缘巧合下我才又开始琢磨这个项目。细节在此不赘述，完整的经历可以去[个人网站项目页](/project/jonshowing-website/)查看。

这里值得一记的是，在设计理念上，我有意在很多地方想向明信片的样式靠拢，因为这些年联系越来越少的好朋友们给我寄过的实体明信片是给了我很多力量和抚慰的事物，我想在自己的线上空间复刻这个感觉。<br>
每5秒钟轮换我拍的照片也是我比较喜爱的设计，我建议您~~也像我一样~~打开之后一直放在那里当作屏保。

</div>
</details>

<script>
(function () {
  try {
    var key = 'jon_home_visited';
    var returning = /(?:^|;\s*)jon_home_visited=1(?:;|$)/.test(document.cookie);
    if (returning) {
      var folds = document.querySelectorAll('.home-fold');
      for (var i = 0; i < folds.length; i += 1) {
        folds[i].removeAttribute('open');
      }
    }
    var cookie = key + '=1; path=/; max-age=31536000; samesite=lax';
    if (window.location.protocol === 'https:') cookie += '; secure';
    document.cookie = cookie;
  } catch (e) {}
})();
</script>

## 最近更新

最近（2026年12月）在Google Antigravity的帮助下彻底重构了本站。
不仅如此，还借助它进行了以下两项工作：一个是[对我在网上发布过的所有文本的语言学分析](/assets/html/writing-style-infographic.html)，另一个是[对上次恋爱进行了完整分析后生成的信息图](/assets/html/meowty-infographic.html)。（但说实话，AI味儿很重，尤其是前一个，没什么太亮眼的结论）
另外值得展示的是，让Antigravity整理我的日记时意外产生的副产品——它居然把我在里面零碎盖的各种印章都给抠出来单独放到一起了，于是我顺便做了个展示柜进行展示：[「图鉴中的日记」特展](/atlas/)

{% include home-reports.html %}

{% include home-pulse.html %}
