---
permalink: /
title: ""
excerpt: ""
author_profile: true
redirect_from: 
  - /about/
  - /about.html
---

{% if site.google_scholar_stats_use_cdn %}
{% assign gsDataBaseUrl = "https://cdn.jsdelivr.net/gh/" | append: site.repository | append: "@" %}
{% else %}
{% assign gsDataBaseUrl = "https://raw.githubusercontent.com/" | append: site.repository | append: "/" %}
{% endif %}
{% assign url = gsDataBaseUrl | append: "google-scholar-stats/gs_data_shieldsio.json" %}
<!-- ========================================================================================================================================== -->
{% include_relative about/about-me.md %}
{% include_relative about/news.md %}
{% include_relative about/publications.md %}
{% include_relative about/honors.md %}
{% include_relative about/educations.md %}
{% include_relative about/teaching.md %}
{% include_relative about/hobbies.md %}
{% include_relative about/paper-reading.md %}
{% include_relative about/reading-notes.md %}
{% include_relative about/rednote-followers.md %}
<!-- ========================================================================================================================================== -->
<style>
/* 只影响正文内容区的超链接：靛绿主导 (#02797C) + 城大紫红点睛 (#971B49) */
.page__content p a,
.page__content li a,
.post-content p a,
.post-content li a {
  color: #02797C;
  background-color: rgba(2, 121, 124, 0.00);
  padding: 2px 4px;
  border-radius: 4px;
  text-decoration: none;
  transition: color 0.18s ease, background-color 0.18s ease;
}

.page__content p strong a,
.page__content li strong a,
.page__content p b a,
.page__content li b a {
  color: #971B49;
}

.page__content p a:hover,
.page__content li a:hover,
.post-content p a:hover,
.post-content li a:hover {
  color: #971B49;
  background-color: rgba(151, 27, 73, 0.09);
}
</style>
<!-- ========================================================================================================================================== -->
