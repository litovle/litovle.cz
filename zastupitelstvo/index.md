---
layout: default
title: Zastupitelstvo
seo_title: Zastupitelstvo města Litovel – přehled zasedání
description: "Přehled zasedání zastupitelstva města Litovel podle volebních období s odkazy na přijatá usnesení, přepisy a shrnutí."
---

<div class="usn-section">
<h1>Zastupitelstvo</h1>

<p>Přehled zasedání s odkazy na přijatá usnesení. U některých zasedání je navíc shrnutí nebo strojový přepis záznamu. Konkrétní rozhodnutí najdete ve <a href="{{ '/usneseni/' | relative_url }}">vyhledávání v usneseních</a>.</p>

{% assign meetings = site.html_pages | where: 'meeting_organ', 'ZM' | sort: 'meeting_date' | reverse %}
{% assign current_term = '' %}
{% for meeting in meetings %}
{% if meeting.term_id != current_term %}
{% unless forloop.first %}</div>{% endunless %}
{% assign current_term = meeting.term_id %}
<h2>{{ meeting.term_label | escape }}</h2>
<div class="usn-year-ro-list">
{% endif %}
<div class="usn-year-ro-card">
<a href="{{ meeting.url | relative_url }}">{{ meeting.meeting_number }}. zasedání <span class="usn-date">{{ meeting.meeting_date | date: "%-d. %-m. %Y" }} · {{ meeting.resolution_count }} usnesení</span></a>
{% include meeting-materials.html term_id=meeting.term_id number=meeting.meeting_number %}
</div>
{% if forloop.last %}</div>{% endif %}
{% endfor %}

<p class="usn-more">Starší zasedání najdete v <a href="{{ '/usneseni/archiv/' | relative_url }}">archivu usnesení</a>.</p>
</div>
