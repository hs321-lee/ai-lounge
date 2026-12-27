"use strict";
const main = document.querySelector("main");
// Keep the native skip link within the active reading/presentation route.
document.querySelector(".skip")?.addEventListener("click", event => {
  event.preventDefault();
  main.focus();
  main.scrollIntoView({ behavior: "auto", block: "start" });
});
let issues = [];
let dailyReports = [];
let guides = [];
// Display labels are kept here; route IDs stay stable for shared links.
const navigationLabels = Object.freeze({ home: "홈", daily: "AI 소식", library: "인사이트", monthly: "함께 보기" });
const escape = value => String(value).replace(/[&<>"']/g, character => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[character]));
const safeUrl = value => { try { const url = new URL(value); return url.protocol === "https:" ? escape(url.href) : "#"; } catch { return "#"; } };
let monthlyMotionCleanup = () => {};
let editorialMotionCleanup = () => {};
let guideScenesCleanup = () => {};
let activeGalleryIssue;
function renderGallery(list, sectionIndex, startIndex = 0) {
  return `<div class="scene-gallery count-${Math.min(list.length,3)}">${list.map((media,mediaIndex)=>`<figure class="story-media"><a class="story-media-open" href="${escape(media.src)}" data-media="${sectionIndex}-${startIndex + mediaIndex}" target="_blank" rel="noopener" aria-label="${escape(media.alt)} · 크게 보기"><img src="${escape(media.src)}" width="${media.width}" height="${media.height}" alt="${escape(media.alt)}" loading="${sectionIndex<2 ? "eager" : "lazy"}" decoding="async"><span class="story-zoom-hint" aria-hidden="true">크게 보기 ↗</span></a><figcaption>${escape(media.caption)}</figcaption></figure>`).join("")}</div>`;
}
function renderMedia(section, sectionIndex) {
  const list = section.media || [];
  if (!list.length) return "";
  if (section.conceptIllustration && list.length > 1) {
    return `<div class="concept-gallery">${renderGallery(list.slice(0, 1), sectionIndex)}<details class="scene-notes study-figures"><summary>실습 그림 보기 · ${list.length - 1}장</summary>${renderGallery(list.slice(1), sectionIndex, 1)}</details></div>`;
  }
  const gallery = renderGallery(list, sectionIndex);
  return list.some(media => media.src === "assets/dental/p2-poster.webp") ? `<details class="original-poster"><summary>원문 패러디 포스터 보기</summary>${gallery}</details>` : gallery;
}
function renderGenerationExample(example) {
  if (!example) return "";
  return `<div class="generation-example"><p>문장 이어쓰기 · 설명용 토큰 예시</p><output aria-live="polite" aria-atomic="true">${escape(example.prompt)}${example.tokens.map(token => `<span hidden>${escape(token)}</span>`).join("")}</output><button type="button" data-next-token>다음 토큰 붙이기</button></div>`;
}
main.addEventListener("click", event => {
  const button = event.target.closest?.("[data-next-token]");
  if (!button) return;
  const output = button.parentElement.querySelector("output");
  const next = output.querySelector("[hidden]");
  if (next) next.hidden = false;
  else output.querySelectorAll("span").forEach(token => { token.hidden = true; });
  button.textContent = output.querySelector("[hidden]") ? "다음 토큰 붙이기" : "다시 시작";
});
function renderScene(section, index) {
  const insight = section.insightId ? guides.find(guide => guide.id === section.insightId) : undefined;
  const text = section.kind === "chapter"
    ? `<p class="chapter-part">${escape(section.part)}</p><h2>${escape(section.heading)}</h2><p class="scene-body">${escape(section.body)}</p><p class="chapter-meta">${section.date ? `<time datetime="${escape(section.date)}">${escape(section.date.replaceAll("-","."))}</time>` : ""}${insight ? `<a href="#post/${encodeURIComponent(insight.id)}">인사이트 보기 ↗</a>` : ""}<a href="${safeUrl(section.url)}" target="_blank" rel="noopener">${section.part === "다음 소개" ? "홈페이지" : "원문"} 보기 ↗</a></p>`
    : `${section.label ? `<p class="scene-label">${escape(section.label)}</p>` : ""}<h2>${escape(section.heading)}</h2>${section.body ? `<p class="scene-body">${escape(section.body)}</p>` : ""}
      ${section.stats ? `<ul class="scene-stats">${section.stats.map(stat=>`<li><strong>${escape(stat.value)}</strong><span>${escape(stat.label)}</span></li>`).join("")}</ul>` : ""}
      ${section.points ? `<ul class="scene-points">${section.points.map(point=>`<li>${escape(point)}</li>`).join("")}</ul>` : ""}
      ${section.steps ? `<ol class="scene-steps">${section.steps.map(step=>`<li>${escape(step)}</li>`).join("")}</ol>` : ""}
      ${section.code ? `<pre class="scene-code">${section.code.map(line=>`<span>$ </span>${escape(line)}`).join("\n")}</pre>` : ""}
      ${section.takeaway ? `<p class="scene-takeaway">${escape(section.takeaway)}</p>` : ""}
      ${section.instructorQuote ? `<figure class="instructor-quote"><blockquote>“${escape(section.instructorQuote.text)}”</blockquote><figcaption>${escape(section.instructorQuote.attribution)}</figcaption></figure>` : ""}
      ${renderGenerationExample(section.generationExample)}
      ${section.courseSource ? `<details class="scene-notes course-source"><summary>자료 · ${escape(section.courseSource.label)}</summary><p>${escape(section.courseSource.detail)}</p></details>` : ""}
      ${section.speakerNotes ? `<details class="scene-notes"><summary>발표 메모</summary><p>${escape(section.speakerNotes)}</p></details>` : ""}`;
  const sceneType = section.kind === "chapter" ? " story-chapter" : section.label ? " story-topic" : "";
  return `<section class="story-scene${sceneType}${section.conceptIllustration ? " story-concept" : ""}${section.media?.length ? " has-media" : ""}" id="scene-${index}" data-scene aria-label="${escape(section.part ? `${section.part} · ${section.heading}` : section.heading)}"><div class="scene-grid"><div class="scene-text">${text}</div>${renderMedia(section,index)}</div></section>`;
}
function slideNav(index, total) {
  return `<nav class="slide-nav" aria-label="슬라이드 이동"><button type="button" data-slide-to="${index-1}"${index===0 ? " disabled" : ""}>이전</button><span aria-label="현재 장">${index+1} / ${total}</span><button type="button" data-slide-to="${index+1}"${index===total-1 ? " disabled" : ""}>다음</button></nav>`;
}
function renderNotebookExcerpt(media, sectionIndex, mediaIndex = 0) {
  const { top, bottom, alt } = media.excerpt;
  const style = `--notebook-ratio:${media.width}/${bottom-top};--notebook-offset:${-100*top/media.height}%`;
  return `<figure class="notebook-excerpt">
    <a class="notebook-window" style="${style}" href="${escape(media.src)}" data-media="${sectionIndex}-${mediaIndex}" target="_blank" rel="noopener" aria-label="${escape(alt)} · 그림 전체 보기">
      <img src="${escape(media.src)}" width="${media.width}" height="${media.height}" alt="${escape(alt)}" loading="lazy" decoding="async">
    </a>
    <figcaption>${escape(media.caption)}</figcaption>
  </figure>`;
}
// Blender 3D 장면: 기본은 정지 그림 + 같은 카메라 투영 좌표의 HTML 라벨.
// recap-3d.js가 WebGL로 같은 모델을 실시간으로 그리면 캔버스가 정지 그림을 덮습니다.
function renderRecapModel(item) {
  const { glb, still, width, height, labels, loop, stillFrame } = item.model;
  const cycle = loop === "cycle" ? ` data-loop="cycle" data-still-frame="${Number(stillFrame) || 0}"` : "";
  return `<div class="recap-stage recap-${escape(item.diagram)}" role="img" aria-label="${escape(item.diagramAlt)}" data-glb="${escape(glb)}"${cycle} style="--stage-ratio:${width}/${height}">
    <img class="recap-still" src="${escape(still)}" width="${width}" height="${height}" alt="" loading="lazy" decoding="async">
    <div class="recap-labels" aria-hidden="true">${labels.map(({ text, anchor, x, y, tone }, order) => `<span class="recap-label recap-label-${escape(tone)}" data-anchor="${escape(anchor)}" style="--x:${x}%;--y:${y}%;--order:${order}">${escape(text)}</span>`).join("")}</div>
  </div>`;
}
function renderRecapFigures(media, sectionIndex) {
  return `<div class="slide-recap-figures">${media.map((item, mediaIndex) => `<figure class="recap-figure">
    <a class="recap-visual" href="${escape(item.src)}" data-media="${sectionIndex}-${mediaIndex}" target="_blank" rel="noopener" aria-label="${escape(item.caption)} 복습 원본 보기">
      ${renderRecapModel(item)}
    </a>
    <figcaption><strong>${escape(item.caption)}</strong><p>${escape(item.description)}</p></figcaption>
  </figure>`).join("")}</div>`;
}
function renderSeminarCalendar({month, events}) {
  const [year, monthNumber] = month.split("-").map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const headers = ["일", "월", "화", "수", "목", "금", "토"];
  const weeks = Array.from({length: Math.ceil((firstWeekday + days) / 7)}, (_, week) => {
    const firstDay = week * 7 - firstWeekday + 1;
    const weekDays = headers.map((_, weekday) => firstDay + weekday);
    const cells = weekDays.map(day => {
      if (day < 1 || day > days) return '<td class="calendar-empty"></td>';
      const date = `${month}-${String(day).padStart(2, "0")}`;
      const event = events.find(({start, end = start}) => day >= start && day <= end);
      return `<td${event ? ` title="${escape(event.activity)}"` : ""}><time datetime="${date}"${event ? ` aria-label="${day}일 · ${escape(event.activity)}"` : ""}>${day}</time></td>`;
    });
    const weekEvents = events.filter(({start, end = start}) => start <= firstDay + 6 && end >= firstDay);
    if (!weekEvents.length) return `<tr class="calendar-dates">${cells.join("")}</tr>`;
    let nextDay = firstDay;
    const bars = weekEvents.map(({start, end = start, label, activity, kind, subject}) => {
      const segmentStart = Math.max(start, firstDay);
      const segmentEnd = Math.min(end, firstDay + 6);
      const gap = segmentStart - nextDay;
      nextDay = segmentEnd + 1;
      const spacer = gap ? `<td colspan="${gap}"></td>` : "";
      return `${spacer}<td colspan="${segmentEnd - segmentStart + 1}"><span class="calendar-bar calendar-${escape(subject ?? kind)}" title="${escape(activity)}">${escape(label)}</span></td>`;
    });
    const tail = firstDay + 7 - nextDay;
    if (tail) bars.push(`<td colspan="${tail}"></td>`);
    return `<tr class="calendar-dates">${cells.join("")}</tr><tr class="calendar-events" aria-hidden="true">${bars.join("")}</tr>`;
  });
  return `<table class="slide-calendar"><caption>${year}년 ${monthNumber}월</caption>
    <thead><tr>${headers.map(day => `<th scope="col">${day}</th>`).join("")}</tr></thead>
    <tbody>${weeks.join("")}</tbody></table>`;
}
function renderSeminarSchedule(months) {
  const [first, ...later] = months;
  return `<div class="slide-schedule">${renderSeminarCalendar(first)}
    <div class="slide-calendar-later">${later.map(renderSeminarCalendar).join("")}</div></div>`;
}
function renderCoursePath(courses) {
  return `<ol class="slide-course-path">${courses.map(({title, days, durationNote, focus, keywords}) => `<li>
    <div class="course-path-header"><h3>${escape(title)}</h3>
      <span class="course-path-duration">${days}일${durationNote ? ` (${escape(durationNote)})` : ""}</span>
    </div>
    <p class="course-path-focus">${escape(focus)}</p>
    <ul class="course-path-keywords">${keywords.map(keyword => `<li>${escape(keyword)}</li>`).join("")}</ul>
  </li>`).join("")}</ol>`;
}
function renderSeminarSlide(section, index, issue) {
  const media = section.media || [];
  const mainFigure = media.length > 0 && !section.stats;
  const notebooks = section.figureLayout === "notebooks";
  const pairedFigures = section.figureLayout === "pair";
  const recapFigures = section.figureLayout === "recap";
  const feature = section.figureLayout === "feature";
  let artwork = "";
  if (notebooks || pairedFigures) {
    artwork = `<div class="${notebooks ? "notebook-spread" : "slide-figure-pair"}">${renderGallery(media, index)}</div>`;
  } else if (recapFigures) {
    artwork = renderRecapFigures(media, index);
  } else if (section.loopFigure) {
    // 7장: 교수님 설명(고도화 → 시장 변화 → 힘을 잃음)을 계속 도는 3D 순환 장면으로 보여 줍니다.
    const { diagram, alt, model, contrast } = section.loopFigure;
    artwork = `<figure class="slide-loop">${renderRecapModel({ diagram, diagramAlt: alt, model })}
      <figcaption class="loop-contrast">${contrast.map(({ label, text }) => `<span><b>${escape(label)}</b>${escape(text)}</span>`).join("")}</figcaption></figure>`;
  } else if (feature) {
    artwork = `<div class="slide-feature-figure">${renderGallery(media.slice(0, 1), index)}</div>`;
  } else if (mainFigure) {
    artwork = media[0].excerpt ? renderNotebookExcerpt(media[0], index) : renderGallery(media.slice(0,1), index);
  }
  const quote = section.instructorQuote;
  const numbers = section.stats?.map(stat => `<div><dt>${escape(stat.label)}</dt><dd>${escape(stat.value)}</dd></div>`).join("");
  const stats = numbers ? `<dl class="slide-numbers">${numbers}</dl>` : "";
  const codeExample = section.code?.length ? `<figure class="slide-code-example">
    ${section.codeCaption ? `<figcaption>${escape(section.codeCaption)}</figcaption>` : ""}
    <pre class="slide-code" aria-label="강조한 코드"><code>${section.code.map(line => {
      const split = line.indexOf(" = ");
      if (line.startsWith("#")) return `<span class="code-note">${escape(line)}</span>`;
      return split < 0 ? escape(line) : `${escape(line.slice(0, split + 3))}<mark>${escape(line.slice(split + 3))}</mark>`;
    }).join("\n")}</code></pre></figure>` : "";
  // 실습 코드의 세 가지 틀(모델·데이터·학습 루프). 오답노트 발췌는 forward 칸 안에 들어갑니다.
  const template = section.codeTemplate ? `<div class="code-template" role="group" aria-label="PyTorch 실습 코드의 세 가지 틀">${section.codeTemplate.map(({label, head, lines, loop}, block) => `
    <section class="template-block${loop ? " template-loop" : ""}" style="--b:${block}">
      <h3>${escape(label)}</h3>
      <code class="template-head">${escape(head)}</code>
      <ol>${lines.map(({code: lineCode, note, excerpt}, line) => `<li style="--l:${line}"><code>${lineCode.split("\n").map(escape).join("<br>")}</code><span>${escape(note)}</span>${excerpt ? codeExample : ""}</li>`).join("")}</ol>
      ${loop ? '<span class="template-loop-mark" aria-hidden="true">↻</span>' : ""}
    </section>`).join("")}</div>` : "";
  const code = template || codeExample;
  const steps = section.steps?.length ? `<ol class="slide-steps">${section.steps.map(step => `<li>${escape(step)}</li>`).join("")}</ol>` : "";
  const examples = section.studyExamples?.length ? `<dl class="slide-study-examples">${section.studyExamples.map(example => `<div><dt>${escape(example.label)}</dt><dd>${escape(example.detail)}${example.code ? `<code><mark>${escape(example.code)}</mark></code>` : ""}</dd></div>`).join("")}</dl>` : "";
  // 마무리 장: 개발 과정 5개 영역의 핵심 → 그 개념이 실제 과제의 부품이 되는 카드
  const summary = section.summaryAreas ? `<div class="slide-summary">
    <ol class="summary-areas">${section.summaryAreas.map(({label, focus, terms}) => `<li><h3>${escape(label)}</h3><p>${escape(focus)}</p><ul>${terms.map(term => `<li data-term="${escape(term)}">${escape(term)}</li>`).join("")}</ul></li>`).join("")}</ol>
    ${section.link ? `<svg class="summary-links" aria-hidden="true" data-from="${escape(section.link.from)}" data-to="${escape(section.link.to)}"></svg>` : ""}
    ${section.application ? (({title, steps, conclusion}) => `<p class="visually-hidden" id="summary-replay-hint">카드를 누르면 개념이 과제로 이어지는 장면을 다시 보여 줍니다.</p>
    <div class="summary-apply" role="button" tabindex="0" aria-describedby="summary-replay-hint">
      <strong class="apply-title">${escape(title)}</strong>
      <ol class="apply-flow">${steps.map(({term, text}, index) => `<li style="--s:${index}">${term ? `<span class="apply-socket"><span class="apply-slot" data-term="${escape(term)}">${escape(term)}</span></span>` : ""}<span>${escape(text)}</span></li>`).join("")}</ol>
      <p class="apply-conclusion"><mark>${escape(conclusion)}</mark></p>
    </div>`)(section.application) : ""}
  </div>` : "";
  const stageLayout = recapFigures ? " slide-stacked slide-recap-stage" : section.coursePath || section.schedule || pairedFigures || feature || summary ? " slide-stacked" : mainFigure || section.loopFigure || numbers || code || steps || examples ? " slide-split" : "";
  return `<section class="story-scene seminar-slide${section.spotlight ? " slide-dark" : ""}${quote ? " slide-quote" : ""}" id="scene-${index}" tabindex="-1" data-scene aria-labelledby="slide-title-${index}">
    <div class="slide-stage${stageLayout}">
      <div class="slide-copy"><p class="scene-label">${escape(section.label)}</p><h2 id="slide-title-${index}">${escape(section.heading)}</h2>
        ${section.body && !section.schedule ? `<p class="slide-body">${escape(section.body)}</p>` : ""}
        ${section.lectureLink || section.recapLink ? `<div class="slide-gallery-links">
          ${section.lectureLink ? `<a class="slide-resource" data-lecture-link href="${monthlyIssueLink(issue)}/lecture-slides">${escape(section.lectureLink)}</a>` : ""}
          ${section.recapLink ? `<a class="slide-resource" data-recap-link href="${illustratedRecapLink(issue)}">${escape(section.recapLink)}</a>` : ""}
        </div>` : ""}
        ${section.linkLabel ? `<a class="slide-resource" href="${safeUrl(section.url)}" target="_blank" rel="noopener">${escape(section.linkLabel)} ↗</a>` : ""}
        ${quote ? `<figure class="instructor-quote"><blockquote>“${escape(quote.text)}”</blockquote><figcaption>${escape(quote.attribution)}</figcaption></figure>` : ""}
        ${section.takeaway && !section.schedule ? `<p class="slide-takeaway">${escape(section.takeaway)}</p>` : ""}
        ${section.emphasis ? `<p class="slide-emphasis"><mark>${escape(section.emphasis)}</mark></p>` : ""}
      </div>
      ${section.coursePath ? renderCoursePath(section.coursePath) : ""}
      ${section.schedule ? `${renderSeminarSchedule(section.schedule)}<p class="schedule-note">${escape(section.body)}</p>` : ""}
      ${artwork}
      ${section.statsCaption ? `<figure class="slide-numbers-figure"><figcaption>${escape(section.statsCaption)}</figcaption>${stats}</figure>` : stats}
      ${code}
      ${steps}
      ${examples}
      ${summary}
    </div>
    <div class="slide-foot">${slideNav(index+1, issue.sections.length+1)}</div></section>`;
}
function monthlyIssueLink(issue) {
  const month = issue.date.slice(0, 7);
  return issues.filter(item => item.date.startsWith(month)).length > 1
    ? `#post/${encodeURIComponent(issue.id)}` : `#monthly/${month}`;
}
function renderMonthlyArchive() {
  document.title = `${navigationLabels.monthly} — AI 라운지`;
  const years = [...new Set(issues.map(issue => issue.date.slice(0, 4)))];
  main.innerHTML = `<div class="monthly-index"><header class="editorial-masthead"><h1>${escape(navigationLabels.monthly)}</h1><p>함께 본 자료를 월별로 쌓습니다. <br>원하는 달을 골라 발표 자료와 원문을 다시 살펴보세요.</p></header>${years.map(year=>`<section class="monthly-year" aria-labelledby="monthly-year-${year}"><h2 id="monthly-year-${year}">${escape(year)}년</h2><div class="monthly-entry-list">${issues.filter(issue=>issue.date.startsWith(year)).map(issue=>{
    const url = monthlyIssueLink(issue);
    const chapters = issue.sections.filter(section=>section.kind === "chapter");
    const coverTopics = chapters.map(section=>section.part === "다음 소개" ? `${section.part} ${section.heading}` : section.part).join(" · ");
    return `<article class="monthly-entry"><a class="monthly-cover" href="${url}" aria-label="${escape(issue.date.slice(0,7).replace("-","."))} ${escape(issue.title)} 발표 자료 보기"><span class="monthly-cover-month" aria-hidden="true">${escape(issue.date.slice(0,7).replace("-","."))}</span><strong class="monthly-cover-title" aria-hidden="true">${escape(issue.title)}</strong>${coverTopics ? `<span class="monthly-cover-topics" aria-hidden="true">${escape(coverTopics)}</span>` : ""}</a><div class="monthly-entry-text"><time datetime="${escape(issue.date.slice(0,7))}">${escape(issue.date.slice(0,7).replace("-","."))}</time><h3><a href="${url}">${escape(issue.title)}</a></h3><p>${escape(issue.summary)}</p>${chapters.length ? `<p class="monthly-entry-topics">${chapters.map(section=>escape(section.part)).join(" · ")}</p>` : ""}<a class="editorial-read" href="${url}">발표 자료 보기 <span aria-hidden="true">↗</span></a></div></article>`;
  }).join("")}</div></section>`).join("") || '<section class="empty"><h2>첫 월간 자료를 준비하고 있습니다.</h2><p>발행한 월의 자료를 이곳에 모읍니다.</p></section>'}</div>`;
}
function renderMissingMonth() {
  document.title = `${navigationLabels.monthly} 자료 안내 — AI 라운지`;
  main.innerHTML = `<section class="page-heading"><h1>해당 월의 자료가 없습니다.</h1><p class="lede">발행한 월을 목록에서 다시 골라 주세요.</p><a class="editorial-read" href="#monthly">${escape(navigationLabels.monthly)} 목록으로 →</a></section>`;
}
function renderMonthlySources(issue) {
  const courseList = issue.sections.map((section, index) => {
    if (!section.courseSource) return "";
    const { label, detail } = section.courseSource;
    return `<li><button class="course-source-jump" data-jump="${index}" type="button" aria-label="${escape(label)} 장면으로 이동">${escape(label)}</button><p>${escape(detail)}</p></li>`;
  }).join("");
  return `<section class="story-sources"><h2>${courseList ? "발표에 사용한 수업·복습 자료" : "출처"}</h2>${issue.sourceNote ? `<p>${escape(issue.sourceNote)}</p>` : ""}${courseList ? `<ol class="course-source-list">${courseList}</ol>` : ""}${issue.sources.length ? `<ul>${issue.sources.map(source=>`<li><a href="${safeUrl(source.url)}" target="_blank" rel="noopener">${escape(source.title)} ↗</a></li>`).join("")}</ul>` : ""}</section>`;
}
function renderNewsRecap(recap) {
  if (!recap) return "";
  const entries = recap.items.map(item => {
    const report = dailyReports.find(post => post.id === item.postId);
    if (!report?.coverImage) return "";
    const { src, alt, width, height } = report.coverImage;
    return `<a class="recap-entry" href="#post/${encodeURIComponent(report.id)}">
      <img src="${escape(src)}" alt="${escape(alt)}" width="${width}" height="${height}" loading="lazy">
      <div><time datetime="${escape(report.date)}">${escape(report.date.slice(5).replace("-","."))}</time>
      <h3>${escape(item.heading)}</h3><p>${escape(item.body)}</p></div></a>`;
  }).join("");
  return entries ? `<details class="news-recap"><summary>${escape(recap.title)}</summary>
    <div class="recap-entries">${entries}</div>
    <p>${escape(recap.prompt)}</p></details>` : "";
}
function renderStoryViewer(browse = false) {
  const controls = browse ? `<div class="story-viewer-controls"><button type="button" data-viewer-prev>이전</button><p data-viewer-source aria-live="polite"></p><button type="button" data-viewer-next>다음</button></div>` : "";
  return `<dialog class="story-viewer" aria-labelledby="screen-viewer-title"><div class="story-viewer-bar"><h2 id="screen-viewer-title">화면 크게 보기</h2><button type="button" data-viewer-close autofocus>닫기 ×</button></div><img class="story-viewer-image" alt="">${controls}</dialog>`;
}
function illustratedRecapLink(issue) {
  return `#monthly/${issue.date.slice(0,7)}/illustrated-recaps`;
}
// 실습 그림 바둑판: 그림만 날짜 순으로 보여 줍니다(설명 문구 없음, alt는 읽기 프로그램용).
// 들어오면 대각선 물결로 떠오르고, 아래 그림은 스크롤해 보일 때 나타나며, 마우스를 올리면 살짝 기울어집니다.
function mountRecapGrid(grid) {
  if (!grid || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return () => {};
  const cards = [...grid.querySelectorAll(".recap-grid-card")];
  const columns = () => getComputedStyle(grid).gridTemplateColumns.split(" ").length || 1;
  const placeWave = () => {
    const count = columns();
    cards.forEach((card, index) => card.style.setProperty("--wave", (index % count) + Math.floor(index / count)));
  };
  placeWave();
  grid.classList.add("motion-ready");
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      observer.unobserve(entry.target);
    }
  }, { rootMargin: "0px 0px -8% 0px" });
  cards.forEach(card => observer.observe(card));
  const tilt = event => {
    const link = event.target.closest?.(".recap-grid-card a");
    if (!link) return;
    const box = link.getBoundingClientRect();
    link.style.setProperty("--ry", `${((event.clientX - box.left) / box.width - .5) * 8}deg`);
    link.style.setProperty("--rx", `${(.5 - (event.clientY - box.top) / box.height) * 8}deg`);
  };
  const untilt = event => {
    const link = event.target.closest?.(".recap-grid-card a");
    if (link && !link.contains(event.relatedTarget)) { link.style.removeProperty("--rx"); link.style.removeProperty("--ry"); }
  };
  grid.addEventListener("pointermove", tilt);
  grid.addEventListener("pointerout", untilt);
  window.addEventListener("resize", placeWave, { passive: true });
  return () => {
    observer.disconnect();
    grid.removeEventListener("pointermove", tilt);
    grid.removeEventListener("pointerout", untilt);
    window.removeEventListener("resize", placeWave);
  };
}
function renderIllustratedRecaps(issue) {
  const items = issue.illustratedRecaps;
  const back = monthlyIssueLink(issue);
  document.title = "그림으로 보는 AI 실습 — AI 라운지";
  main.innerHTML = `<article class="illustrated-recaps">
    <header class="recap-page-heading">
      <a class="recap-page-back" href="${back}">← 발표 자료로 돌아가기</a>
      <h1>그림으로 보는 AI 실습</h1>
    </header>
    <ol class="recap-grid">${items.map((item, index) => `<li class="recap-grid-card" style="--i:${index}">
      <a href="${escape(item.src)}" data-media="0-${index}" target="_blank" rel="noopener" aria-label="${escape(item.alt)} · 크게 보기">
        <img src="${escape(item.src)}" alt="${escape(item.alt)}" width="${item.width}" height="${item.height}" loading="${index < 4 ? "eager" : "lazy"}" decoding="async">
      </a></li>`).join("")}</ol>
    <p class="recap-page-end"><a class="recap-page-back" href="${back}">← 발표 자료로 돌아가기</a></p>
  </article>${renderStoryViewer()}`;
  const disposeMedia = window.MonthlyMedia?.mount(main, [{ media: items }]) || (() => {});
  const disposeGrid = mountRecapGrid(main.querySelector(".recap-grid"));
  monthlyMotionCleanup = () => { disposeGrid(); disposeMedia(); };
}
function renderLectureSlides(issue) {
  const { lectureSlides: days } = issue;
  const back = monthlyIssueLink(issue);
  const dayLabel = date => `${Number(date.slice(5,7))}월 ${Number(date.slice(8))}일`;
  const slideCount = days.reduce((count, day) => count + day.slides.length, 0);
  let slideIndex = 0;
  document.title = `${days.length}일의 강의 슬라이드 — AI 라운지`;
  main.innerHTML = `<article class="illustrated-recaps lecture-slides">
    <header class="recap-page-heading">
      <a class="recap-page-back" href="${back}">← 발표 자료로 돌아가기</a>
      <h1>${days.length}일의 강의 슬라이드</h1>
      <p>${escape(dayLabel(days[0].date))}~${escape(dayLabel(days.at(-1).date))} · ${slideCount}장</p>
    </header>
    <nav class="lecture-date-nav" aria-label="날짜별 강의 보기">${days.map(({date, subject}) => `<button type="button" data-scroll="lecture-${escape(date)}">${escape(date.slice(5).replace("-", "."))} ${escape(subject)}</button>`).join("")}</nav>
    ${days.map(({date, subject, heading, slides}, dayIndex) => `<section class="lecture-day" id="lecture-${escape(date)}" tabindex="-1" aria-labelledby="lecture-title-${escape(date)}">
      <p><time datetime="${escape(date)}">${escape(dayLabel(date))}</time> <span>· ${escape(subject)}</span></p>
      <h2 id="lecture-title-${escape(date)}">${escape(heading)}</h2>
      <div class="lecture-slide-grid">${slides.map(slide => `<figure class="recap-grid-card">
        <a href="${escape(slide.src)}" data-media="0-${slideIndex++}" target="_blank" rel="noopener" aria-label="${escape(slide.caption)} · 크게 보기">
          <img src="${escape(slide.src)}" width="${slide.width}" height="${slide.height}" alt="${escape(slide.alt)}" loading="${dayIndex === 0 ? "eager" : "lazy"}" decoding="async">
        </a>
        <figcaption><strong>${escape(slide.caption)}</strong><p>${escape(slide.description)}</p></figcaption>
      </figure>`).join("")}</div>
    </section>`).join("")}
    <p class="recap-page-end"><a class="recap-page-back" href="${back}">← 발표 자료로 돌아가기</a></p>
  </article>${renderStoryViewer(true)}`;
  const disposeMedia = window.MonthlyMedia?.mount(main, [{ media: days.flatMap(day => day.slides) }]) || (() => {});
  monthlyMotionCleanup = disposeMedia;
  if (!("IntersectionObserver" in window) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add("is-in");
      observer.unobserve(entry.target);
    }
  }, { threshold: .12 });
  main.querySelectorAll(".lecture-day").forEach(day => observer.observe(day));
  monthlyMotionCleanup = () => { observer.disconnect(); disposeMedia(); };
}
function renderIssue(issue) {
  document.title = `${issue.title} — AI 라운지`;
  const slides = issue.presentation === "slides";
  const benefits = issue.coverBenefits;
  const chapters = issue.sections.map((section,index)=>({ section, index })).filter(item=>item.section.kind === "chapter");
  main.innerHTML = `<div class="monthly-detail-nav"><a href="#monthly">← ${escape(navigationLabels.monthly)} 목록</a><time datetime="${escape(issue.date.slice(0,7))}">${escape(issue.date.slice(0,7).replace("-","."))}</time></div><div class="monthly-story${slides ? " seminar-deck" : ""}"><section class="story-scene story-cover"${slides ? ' tabindex="-1"' : ""} data-scene aria-label="표지"><p class="story-edition">${escape(issue.date.slice(0,7).replace("-","."))} · ${escape(navigationLabels.monthly)} · AI 라운지</p>${benefits ? '<div class="seminar-cover-lead"><div>' : ""}${issue.coverArt ? '<div class="concept-cover-lead"><div>' : ""}<h1>${escape(issue.title)}</h1><p class="story-deck">${escape(issue.summary)}</p>
  ${issue.coverNote ? `<p class="monthly-public-note">${escape(issue.coverNote)}</p>` : ""}
  ${issue.coverArt ? `</div><img src="${escape(issue.coverArt.src)}" alt="${escape(issue.coverArt.alt)}" width="${issue.coverArt.width}" height="${issue.coverArt.height}"></div>` : ""}
  ${issue.coverTopics?.length ? `<ul class="scene-stats story-cover-topics" aria-label="교육 과정">${issue.coverTopics.map(topic=>`<li><strong>${escape(topic.title)}</strong><span>${escape(topic.description)}</span></li>`).join("")}</ul>` : ""}
  ${benefits ? `</div><section class="seminar-cover-benefits" aria-labelledby="seminar-benefits-title"><h2 id="seminar-benefits-title">${escape(benefits.title)}</h2><dl>${benefits.items.map(({label, value}) => `<div><dt>${escape(label)}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>
    ${benefits.condition ? `<p class="seminar-benefit-condition">${escape(benefits.condition)}</p>` : ""}
    ${benefits.exception ? `<p class="seminar-benefit-exception">${escape(benefits.exception)}</p>` : ""}
    <p>${escape(benefits.note)}</p></section></div>` : ""}
  ${chapters.length ? `<ol class="story-chapters">${chapters.map(({section,index})=>`<li><span class="chapter-part">${escape(section.part)}</span><strong>${escape(section.heading)}</strong><span class="chapter-actions"><button type="button" class="story-jump" data-jump="${index}">바로 가기</button><a href="${safeUrl(section.url)}" target="_blank" rel="noopener">${section.part === "다음 소개" ? "홈페이지" : "원문"} ↗</a></span></li>`).join("")}</ol>` : ""}
  ${slides ? `<div class="slide-foot">${slideNav(0, issue.sections.length+1)}</div>` : `<p class="story-hint">발표할 때는 <kbd>→</kbd> <kbd>←</kbd> 키로 장면을 넘기고, 화면을 누르면 크게 봅니다.</p>`}</section>
  <div class="story-progress" aria-hidden="true"><span></span></div>
  ${issue.sections.map((section, index) => slides ? renderSeminarSlide(section, index, issue) : renderScene(section, index)).join("")}
  ${renderNewsRecap(issue.newsRecap)}
  ${renderMonthlySources(issue)}
  ${renderStoryViewer()}
  ${issues.length > 1 ? `<section class="monthly-archive"><h2>다른 달의 자료</h2>${issues.filter(item=>item.id!==issue.id).map(item=>`<p><a href="${monthlyIssueLink(item)}">${escape(item.title)} →</a></p>`).join("")}</section>` : ""}</div>`;
  const disposeMotion = window.MonthlyMotion?.mount(main) || (() => {});
  // 실시간 3D는 해당 카드가 있는 발표에서만 불러오며, 실패하면 정지 그림이 그대로 남습니다.
  let dispose3D = () => {};
  let unmounted = false;
  // 첫 화면 등장 효과와 겹치지 않도록, 표지 효과가 끝난 뒤 한가한 틈에 미리 준비합니다.
  // 그 전에 3D가 있는 장 가까이(한 화면 거리) 가면 바로 불러옵니다.
  const recapStage = main.querySelector(".recap-stage[data-glb]");
  let nearObserver, settleTimer = 0, loaded = false;
  const load3D = () => {
    if (loaded || unmounted) return;
    loaded = true;
    nearObserver?.disconnect();
    if (settleTimer) clearTimeout(settleTimer);
    import("./recap-3d.js").then(({ mountRecap3D }) => { if (!unmounted) dispose3D = mountRecap3D(main); }).catch(() => {});
  };
  if (recapStage) {
    if ("IntersectionObserver" in window) {
      nearObserver = new IntersectionObserver(entries => { if (entries.some(entry => entry.isIntersecting)) load3D(); }, { rootMargin: "100% 0px 100% 0px" });
      nearObserver.observe(recapStage.closest("[data-scene]") || recapStage);
    }
    const whenIdle = "requestIdleCallback" in window ? callback => requestIdleCallback(callback, { timeout: 2000 }) : callback => callback();
    settleTimer = setTimeout(() => whenIdle(load3D), 4500);
  }
  const disposeMedia = window.MonthlyMedia?.mount(main, issue.sections) || (() => {});
  monthlyMotionCleanup = () => { unmounted = true; nearObserver?.disconnect(); if (settleTimer) clearTimeout(settleTimer); dispose3D(); disposeMedia(); disposeMotion(); };
}
function setView(view, presentation = false) {
  document.body.classList.toggle("monthly-view", presentation);
  document.body.classList.toggle("monthly-archive-view", view === "monthly" && !presentation);
  document.body.classList.toggle("home-view", view === "home");
  document.querySelector(".wordmark").href = "#home";
  document.querySelector(".menu-bar nav").innerHTML = Object.entries(navigationLabels)
    .map(([id, label]) => `<a href="#${id}"${view === id ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  document.querySelector("footer").innerHTML = '<span><strong>AI 라운지</strong> · 공개 자료를 읽고 정리하는 개인 프로젝트</span><span>원문 · 직접 작성한 요약 · AI 생성 삽화</span>';
}
function topicLabel(text) {
  const label = String(text || "").split(/[:：,，]/)[0].trim();
  return label.length > 24 ? `${label.slice(0, 23)}…` : label;
}
function renderTopicMarquee() {
  const seen = new Set();
  const topics = [];
  const add = (text, id) => { const label = topicLabel(text); if (label && !seen.has(label)) { seen.add(label); topics.push({ label, id }); } };
  dailyReports.slice(0, 5).forEach(report => {
    report.sections.forEach(section => add(section.heading, report.id));
    (report.radar || []).forEach(repo => add(repo.headline || repo.repo, report.id));
  });
  guides.forEach(guide => add(guide.title, guide.id));
  if (topics.length < 4) return "";
  const chips = topics.slice(0, 18).map(topic => `<li><a href="#post/${encodeURIComponent(topic.id)}">${escape(topic.label)}</a></li>`).join("");
  return `<section class="topic-marquee" aria-labelledby="topic-marquee-title" data-reveal><h2 id="topic-marquee-title" class="eyebrow">최근 읽은 주제</h2><div class="topic-marquee-window"><div class="topic-marquee-track"><ul>${chips}</ul><ul aria-hidden="true">${chips.replaceAll('<a ', '<a tabindex="-1" ')}</ul></div></div></section>`;
}
const readingPrinciples = Object.freeze([
  { icon: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3.5 3 14.5 0 18M12 3c-3 3.5-3 14.5 0 18", title: "공개 자료로", body: "누구나 볼 수 있는 강연·발표·공식 문서를 읽고 정리합니다." },
  { icon: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7", title: "원문 링크", body: "모든 글에 원문과 날짜를 남겨, 직접 확인할 수 있게 합니다." },
  { icon: "M5 5h6v14H5zM13 5h6v6h-6zM13 13h6v6h-6z", title: "요약과 삽화 구분", body: "직접 쓴 요약·활용 해석과 AI로 만든 삽화를 따로 표시합니다." },
  { icon: "M6 18V10M12 18V6M18 18v-5", title: "수치는 작성자 보고", body: "자료 속 숫자는 원문 작성자의 보고로 옮기고, 따로 검증한 값처럼 쓰지 않습니다." },
  { icon: "M7 4h7l4 4v12H7zM14 4v4h4", title: "원본 파일은 링크로", body: "PDF 같은 원본 파일은 올리지 않고 원문 위치로 연결합니다." },
  { icon: "M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3", title: "활용은 제안으로", body: "업무 활용 아이디어는 직접 해 본 결과가 아닌 제안으로 구분해 씁니다." }
]);
function renderReadingPrinciples() {
  return `<section class="reading-principles" aria-labelledby="reading-principles-title"><div class="home-section-heading" data-reveal><div><p class="eyebrow">읽는 기준</p><h2 id="reading-principles-title">AI 라운지는 이렇게 읽습니다.</h2></div></div><ul class="principle-grid" data-reveal>${readingPrinciples.map(item=>`<li><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${item.icon}"/></svg><h3>${escape(item.title)}</h3><p>${escape(item.body)}</p></li>`).join("")}</ul></section>`;
}
function renderHomeClosing() {
  return `<section class="home-closing" aria-labelledby="home-closing-title" data-reveal><span class="logo-pill closing-pill" aria-hidden="true">ai.</span><h2 id="home-closing-title">다음 자료가 올라오면<br>여기서 만나요.</h2><p>매일의 AI 소식, 깊이 읽은 인사이트, 한 달에 한 번 함께 보는 자료를 모읍니다.</p><nav class="closing-actions" aria-label="AI 라운지 둘러보기"><a class="signature-button" href="#daily">${escape(navigationLabels.daily)} <span aria-hidden="true">→</span></a><a class="source-original-link" href="#library">${escape(navigationLabels.library)}</a><a class="source-original-link" href="#monthly">${escape(navigationLabels.monthly)}</a></nav></section>`;
}
function renderHome() {
  document.title = "AI 라운지 — 읽고, 이해하고, 써보는 AI";
  const feature = guides.find(guide => guide.id === "ai2027-delegation-2026-10-29");
  const daily = dailyReports[0];
  const issue = issues[0];
  const cover = daily?.coverImage;
  const hasCover = cover && cover.date === daily.date && cover.src === `assets/daily/${daily.date}.webp`;
  main.innerHTML = `<div class="editorial-lounge lounge-home">
    ${feature ? `<section class="home-feature" aria-labelledby="home-feature-title"><div class="home-feature-copy"><p class="hero-badge"><span class="season-dot" aria-hidden="true"></span>이번에 함께 읽을 자료 · <time datetime="${escape(feature.sourceMonth || feature.date)}">${escape((feature.sourceMonth || feature.date).replaceAll("-", "."))}</time></p><p class="home-feature-byline">김덕진 · AI 2027 강연</p><h1 id="home-feature-title">AI에 맡기고,<br><em>핵심은 이해하기</em></h1><p class="home-feature-deck">AI에 무엇을 맡기고, 사람은 무엇을 이해해야 할까요? <br>공개 강연에서 고른 세 가지 관점으로 읽습니다.</p><div class="source-story-actions"><a class="signature-button" href="#post/${encodeURIComponent(feature.id)}">핵심 요약 읽기 <span aria-hidden="true">→</span></a><a class="source-original-link" href="${safeUrl(feature.sources[0]?.url)}" target="_blank" rel="noopener">강연 원문 보기 ↗</a></div><dl class="home-stats"><div><dt>AI 소식</dt><dd><span class="stat-value">${dailyReports.length}</span>편</dd></div><div><dt>인사이트</dt><dd><span class="stat-value">${guides.length}</span>개</dd></div><div><dt>함께 보기</dt><dd><span class="stat-value">${issues.length}</span>회</dd></div></dl></div><div class="home-feature-art" data-reveal>${renderSourcePreview(feature,true,"이번에 읽는 자료")}<p class="home-feature-credit">원자료 · 김덕진, 2026.10.28 교보문고 강연 · 대표 표지는 원자료의 실제 첫 장 축소본</p></div></section><ol class="home-feature-points" data-reveal aria-label="세 가지 관점">${feature.highlights.map((point,index)=>`<li><a href="#post/${encodeURIComponent(feature.id)}"><span>${String(index+1).padStart(2,"0")}</span><p>${escape(point)}</p></a></li>`).join("")}</ol>` : '<header class="editorial-masthead"><h1>AI 라운지</h1><p>첫 인사이트를 준비하고 있습니다.</p></header>'}
    ${renderTopicMarquee()}
    <section class="home-daily" aria-labelledby="home-daily-title" data-reveal><div class="home-section-heading"><div><p class="eyebrow">${escape(navigationLabels.daily)}</p><h2 id="home-daily-title">오늘의 AI, 한 장으로.</h2></div><a href="#daily">지난 ${escape(navigationLabels.daily)}까지 보기 →</a></div>
    ${daily ? `<article class="home-daily-feature${hasCover ? " has-cover" : ""}">${hasCover ? `<a class="home-daily-art" href="#post/${encodeURIComponent(daily.id)}" aria-label="${escape(daily.title)} · 데일리 읽기"><img src="${escape(cover.src)}" alt="${escape(cover.alt)}" width="${cover.width}" height="${cover.height}" loading="lazy" decoding="async"></a>` : ""}<div class="home-daily-text"><p class="editorial-story-meta"><span>${escape(navigationLabels.daily)}</span><time datetime="${escape(daily.date)}">${escape(daily.date.replaceAll("-", "."))}</time></p><h3><a href="#post/${encodeURIComponent(daily.id)}">${escape(daily.title)}</a></h3><p>${escape(daily.summary)}</p><a class="editorial-read" href="#post/${encodeURIComponent(daily.id)}">그림과 함께 읽기 <span aria-hidden="true">↗</span></a><p class="home-small-note">날짜별 원문과 요약을 함께 보관합니다.</p></div></article>` : '<p class="empty">첫 AI 소식을 준비하고 있습니다.</p>'}</section>
    <section class="home-insights" aria-labelledby="home-insights-title"><div class="home-section-heading" data-reveal><div><p class="eyebrow">${escape(navigationLabels.library)}</p><h2 id="home-insights-title">다른 관점도 펼쳐보세요.</h2></div><a href="#library">인사이트 모두 보기 →</a></div><div class="home-insight-list">${guides.filter(guide=>guide.id!==feature?.id).slice(0,2).map(guide=>`<article class="home-insight" data-reveal>${renderSourcePreview(guide)}<div class="home-insight-copy"><p class="editorial-story-meta"><span>${escape(guide.sourceLabel || "공개 자료")}</span></p><h3><a href="#post/${encodeURIComponent(guide.id)}">${escape(guide.title)}</a></h3><p>${escape(guide.highlights?.[0] || guide.summary)}</p><a class="editorial-read" href="#post/${encodeURIComponent(guide.id)}">핵심 세 가지 <span aria-hidden="true">↗</span></a></div></article>`).join("")}</div></section>
    <section class="home-monthly" aria-labelledby="home-monthly-title" data-reveal><div><p class="eyebrow">${escape(navigationLabels.monthly)}${issue ? ` · ${escape(issue.date.slice(0,7).replace("-", "."))}` : ""}</p><h2 id="home-monthly-title">${issue ? escape(issue.title) : "한 달의 자료를 함께 읽습니다"}</h2><p>${issue ? escape(issue.summary) : "첫 월간 소개를 준비하고 있습니다."}</p></div><a href="#monthly">${escape(navigationLabels.monthly)} 목록 <span aria-hidden="true">↗</span></a></section>${renderReadingPrinciples()}${renderHomeClosing()}</div>`;
  bindGuideNoteErrors();
  bindSourcePreviewErrors();
  const dailyImage = main.querySelector(".home-daily-art img");
  if (dailyImage) {
    const hideBrokenCover = () => { dailyImage.closest("a").hidden = true; dailyImage.closest("article").classList.remove("has-cover"); };
    dailyImage.addEventListener("error", hideBrokenCover, { once: true });
    if (dailyImage.complete && !dailyImage.naturalWidth) hideBrokenCover();
  }
}
function mountEditorialMotion() {
  const preference = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  if (preference?.matches || !("IntersectionObserver" in window)) return () => {};
  const animations = new Set();
  let observer;
  try {
    observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      if (preference?.matches || typeof entry.target.animate !== "function") return;
      try {
        const animation = entry.target.animate([{opacity:0,transform:"translateY(22px)"},{opacity:1,transform:"none"}], {duration:650,easing:"cubic-bezier(.16,1,.3,1)"});
        animations.add(animation);
        animation.onfinish = animation.oncancel = () => animations.delete(animation);
      } catch { /* Progressive enhancement: content remains visible. */ }
    }), {rootMargin:"0px 0px -5% 0px",threshold:.04});
    main.querySelectorAll("[data-reveal]").forEach(element=>observer.observe(element));
  } catch { observer?.disconnect(); return () => {}; }
  const stop = () => { observer.disconnect(); animations.forEach(animation=>animation.cancel()); animations.clear(); };
  preference?.addEventListener?.("change",stop);
  return () => { stop(); preference?.removeEventListener?.("change",stop); };
}
function renderInsight(section, index) {
  const number = String(index + 1).padStart(2, "0");
  const fullText = section.summary ? `<details class="daily-details"><summary>상세 내용 · 적용 방법</summary><p class="insight-body">${escape(section.body)}</p>${section.takeaway ? `<div class="insight-takeaway"><strong>해석</strong><p>${escape(section.takeaway)}</p></div>` : ""}${section.action ? `<div class="insight-action"><strong>써볼 지점</strong><p>${escape(section.action)}</p></div>` : ""}</details>` : "";
  return `<section class="insight daily-item" id="daily-insight-${index}" tabindex="-1"><div class="insight-meta"><span class="item-number">${number}</span><span>${section.threadsUrl ? "초이 Threads · " : ""}${escape(section.label || "AI 인사이트")}</span>${section.date ? `<time datetime="${escape(section.date)}">${escape(section.date)}</time>` : ""}</div><h3>${escape(section.heading)}</h3><p class="insight-body">${escape(section.summary || section.body)}</p>${section.relevance ? `<p class="item-relevance"><strong>왜 중요한가</strong>${escape(section.relevance)}</p>` : ""}${fullText}${!section.summary && section.takeaway ? `<div class="insight-takeaway"><strong>왜 볼까</strong><p>${escape(section.takeaway)}</p></div>` : ""}${!section.summary && section.action ? `<div class="insight-action"><strong>써볼 지점</strong><p>${escape(section.action)}</p></div>` : ""}${section.url ? `<a class="daily-source-link" href="${safeUrl(section.url)}" target="_blank" rel="noopener">${section.sourceName ? escape(section.sourceName) : "공식 원문"} ↗</a>` : ""}${section.threadsUrl ? ` <a class="daily-source-link" href="${safeUrl(section.threadsUrl)}" target="_blank" rel="noopener">초이 원문 ↗</a>` : ""}</section>`;
}
function renderRadar(repo, index, offset) {
  return `<section class="radar-entry daily-item" id="daily-repo-${index}" tabindex="-1"><div class="insight-meta"><span class="item-number">${String(offset + index + 1).padStart(2,"0")}</span><span>${escape(repo.label)}</span></div><h3>${escape(repo.headline || repo.repo)}</h3><a class="repo-name" href="${safeUrl(repo.url)}" target="_blank" rel="noopener">${escape(repo.repo)} ↗</a><p>${escape(repo.description)}</p><p class="item-relevance"><strong>써볼 이유</strong>${escape(repo.why)}</p><details class="daily-details"><summary>시작 방법 · 주의점 · 인기 근거</summary><dl><dt>먼저 해볼 것</dt><dd>${escape(repo.try)}</dd><dt>확인할 제약</dt><dd>${escape(repo.limitation)}</dd></dl><p class="radar-signal">${escape(repo.signal)}<small>확인 ${escape(repo.checkedAt)} · <a href="${safeUrl(repo.sourceUrl)}" target="_blank" rel="noopener">집계 근거 ↗</a></small></p></details></section>`;
}
function renderDailyCover(report) {
  const cover = report.coverImage;
  if (!cover || cover.date !== report.date || cover.src !== `assets/daily/${report.date}.webp`) return "";
  return `<a class="daily-cover-link" href="${escape(cover.src)}" target="_blank" rel="noopener" aria-label="${escape(report.date)} 한 장 요약 · 원본 크기로 보기 (새 탭)"><figure class="daily-cover"><img src="${escape(cover.src)}" alt="${escape(cover.alt)}" width="${cover.width}" height="${cover.height}" loading="lazy" decoding="async"><figcaption><strong>한 장 요약</strong><span>핵심 소식과 활용 프롬프트를 담은 AI 생성 삽화</span><span class="daily-cover-action">원본 크기로 보기 <span aria-hidden="true">↗</span></span></figcaption></figure></a>`;
}
const weekdays = Object.freeze(["일", "월", "화", "수", "목", "금", "토"]);
function dailyDateParts(date) {
  const [year, month, day] = date.split("-").map(Number);
  return { short: `${month}.${String(day).padStart(2, "0")}`, weekday: weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()] };
}
// ISO calendar dates keep the ten-day window independent of the visitor's timezone.
function koreanToday() {
  return new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}
function recentDailyRange(today = koreanToday()) {
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - 9);
  return { start: start.toISOString().slice(0, 10), end: today };
}
function dailyContext(month = "") {
  const range = recentDailyRange();
  const reports = dailyReports.filter(item => item.date <= range.end && (month ? item.date.startsWith(`${month}-`) : item.date >= range.start));
  return { month, reports, range };
}
function dailyLink(report, context) {
  return context.month ? `#daily/${report.date.slice(0, 7)}/${report.date.slice(8)}` : `#post/${encodeURIComponent(report.id)}`;
}
function renderDailyArchiveNavigation(context) {
  const months = [...new Set(dailyReports.map(item => item.date.slice(0, 7)))];
  return `<div class="daily-history"><nav class="daily-archive-nav" aria-label="AI 소식 기간 선택"><a href="#daily"${!context.month ? ' aria-current="true"' : ""}>최근 10일</a><span class="daily-archive-label">월별 보관함</span>${months.map(month => {
    const [year, number] = month.split("-");
    const count = dailyReports.filter(item => item.date.startsWith(`${month}-`)).length;
    return `<a href="#daily/${month}"${context.month === month ? ' aria-current="true"' : ""}>${year}년 ${Number(number)}월 <span>· ${count}편</span></a>`;
  }).join("")}</nav><p class="daily-period">${context.month ? `${context.month.slice(0,4)}년 ${Number(context.month.slice(5))}월 전체 · ${context.reports.length}편` : `최근 10일 · ${context.range.start.replaceAll("-", ".")} — ${context.range.end.replaceAll("-", ".")} · 한국 시간`}</p></div>`;
}
function renderDailyDates(report, context) {
  if (!context.reports.length) return "";
  return `<nav class="daily-dates" aria-label="날짜별 ${escape(navigationLabels.daily)}"><ol>${context.reports.map(item => {
    const parts = dailyDateParts(item.date);
    const current = item.id === report?.id;
    return `<li><a href="${dailyLink(item, context)}"${current ? ' aria-current="page"' : ""} title="${escape(item.title)}"><span class="date-day">${parts.short}</span><span class="date-week">${parts.weekday}</span>${item.id === dailyReports[0]?.id ? '<span class="date-latest">최신</span>' : ""}<span class="visually-hidden"> · ${escape(item.title)}</span></a></li>`;
  }).join("")}</ol></nav>`;
}
function renderDailyPager(report, context) {
  const index = context.reports.findIndex(item => item.id === report.id);
  const newer = context.reports[index - 1];
  const older = context.reports[index + 1];
  if (!newer && !older) return "";
  const link = (item, direction) => {
    const parts = dailyDateParts(item.date);
    return `<a class="daily-pager-${direction}" href="${dailyLink(item, context)}" rel="${direction === "older" ? "prev" : "next"}"><span class="daily-pager-label">${direction === "older" ? `← 이전 소식 · ${parts.short} ${parts.weekday}` : `${parts.short} ${parts.weekday} · 다음 소식 →`}</span><strong>${escape(item.title)}</strong></a>`;
  };
  return `<nav class="daily-pager" aria-label="이전·다음 ${escape(navigationLabels.daily)}">${older ? link(older, "older") : "<span></span>"}${newer ? link(newer, "newer") : ""}</nav>`;
}
function editionMeta(report) {
  if (!report.editionMode) return report.editionKind === "practice-note" ? "활용 노트" : "이날의 핵심";
  if (report.supplementOn) return `지니 보충판 · 기준 ${escape(report.coverageDate.slice(5).replace("-", "."))} · ${escape(report.supplementOn.slice(5).replace("-", "."))} 작성`;
  const mode = report.editionMode === "genie" ? "지니 특별판" : "초이 3 + 지니 2";
  const restored = report.restoredOn ? ` · ${escape(report.restoredOn.slice(5).replace("-", "."))} 복구` : "";
  return `${mode} · 집계 ${escape(report.coverageDate.slice(5).replace("-", "."))}${restored}`;
}
function renderDaily(report, context = dailyContext(), missing = false) {
  document.title = `${navigationLabels.daily} — AI 라운지`;
  const history = renderDailyDates(report, context);
  const practiceNote = report?.editionKind === "practice-note";
  const contents = report ? [...report.sections.map((section,index)=>({id:`daily-insight-${index}`,title:section.heading,type:"AI"})),...(report.radar || []).map((repo,index)=>({id:`daily-repo-${index}`,title:repo.headline || repo.repo,type:"GitHub"})),...(report.recipe ? [{id:"daily-recipe",title:report.recipe.heading,type:"실전"}] : [])] : [];
  main.innerHTML = `<header class="editorial-masthead daily-page-head"><h1>${escape(navigationLabels.daily)}</h1><p>매일의 AI 소식과 바로 써볼 방법을 정리합니다.</p></header>${renderDailyArchiveNavigation(context)}${history}
    ${report ? `<article class="daily-edition${practiceNote ? " practice-note" : ""}"><div class="daily-feature"><div class="daily-feature-text"><header class="daily-lead"><div class="daily-edition-meta"><time datetime="${escape(report.date)}">${escape(report.date.replaceAll("-","."))}</time><span>${editionMeta(report)}</span></div><h2>${escape(report.title)}</h2><p class="daily-lead-summary">${escape(report.summary)}</p></header>
    <nav class="daily-headlines" aria-label="선택한 날짜의 목차"><p class="eyebrow">이날의 목차</p><ol>${contents.map((item,index)=>`<li><button type="button" data-scroll="${item.id}"><span class="toc-number">${String(index+1).padStart(2,"0")}</span><strong>${escape(item.title)}</strong><span class="toc-type">${item.type}</span></button></li>`).join("")}</ol></nav></div>
    ${renderDailyCover(report)}</div>
    ${report.highlights?.length ? practiceNote ? `<aside class="daily-practice-summary" aria-label="활용 노트 핵심 요약"><h3>핵심 세 줄</h3><ul>${report.highlights.map(item=>`<li>${escape(item)}</li>`).join("")}</ul></aside>` : `<details class="daily-details edition-overview"><summary>오늘의 브리핑 요점</summary><ul>${report.highlights.map(item=>`<li>${escape(item)}</li>`).join("")}</ul></details>` : ""}
    <div class="daily-columns${report.radar?.length ? " has-radar" : ""}"><section class="daily-insights" id="daily-insights"><div class="daily-section-title"><p class="eyebrow">${practiceNote ? "PRACTICE NOTES" : "WHAT CHANGED"}</p><h2>${practiceNote ? "AI 활용 노트" : "AI 인사이트"}</h2></div>${report.sections.map(renderInsight).join("")}</section>
    ${report.radar?.length ? `<aside class="daily-radar" id="daily-radar"><div class="daily-section-title"><p class="eyebrow">WORTH A LOOK</p><h2>GitHub · 스킬 발견</h2></div>${report.radar.map((repo,index)=>renderRadar(repo,index,report.sections.length)).join("")}</aside>` : ""}</div>
    ${report.recipe ? `<section class="daily-recipe daily-item" id="daily-recipe" tabindex="-1"><div class="daily-section-title"><p class="eyebrow">${String(contents.length).padStart(2,"0")} / TRY IT TODAY</p><h2>${escape(report.recipe.heading)}</h2><p>${escape(report.recipe.description)}</p></div><div class="recipe-grid"><ol>${report.recipe.steps.map(step=>`<li>${escape(step)}</li>`).join("")}</ol><div><div class="recipe-prompt-header"><p class="recipe-prompt-label">에이전트에 이렇게 요청해 보세요</p><button type="button" class="copy-prompt">프롬프트 복사</button></div><pre class="recipe-prompt" tabindex="0" aria-label="복사할 프롬프트">${escape(report.recipe.prompt)}</pre><p class="copy-status" role="status"></p><p class="recipe-limit">${escape(report.recipe.limitation)}</p></div></div></section>` : ""}
    <details class="daily-sources daily-details" id="daily-sources"><summary>원문과 참고 자료 · ${report.sources.length}개</summary><ul>${report.sources.map(source=>`<li><a href="${safeUrl(source.url)}" target="_blank" rel="noopener">${escape(source.title)} ↗</a></li>`).join("")}</ul></details>${renderDailyPager(report, context)}</article>` : `<section class="empty"><h2>${missing ? "해당 날짜의 AI 소식이 없습니다." : "최근 10일 동안 발행한 AI 소식이 없습니다."}</h2><p>위의 월별 보관함에서 발행한 소식을 골라 주세요.</p></section>`}`;
  const coverImage = main.querySelector(".daily-cover img");
  if (coverImage) {
    const hideBrokenCover = () => { coverImage.closest(".daily-cover-link").hidden = true; };
    coverImage.addEventListener("error", hideBrokenCover, { once: true });
    if (coverImage.complete && !coverImage.naturalWidth) hideBrokenCover();
  }
  const dateStrip = main.querySelector(".daily-dates ol");
  const currentDate = dateStrip?.querySelector('[aria-current="page"]');
  if (dateStrip && currentDate) dateStrip.scrollLeft = currentDate.offsetLeft - (dateStrip.clientWidth - currentDate.offsetWidth) / 2;
  main.querySelector(".copy-prompt")?.addEventListener("click",async()=>{
    const status = main.querySelector(".copy-status");
    try {
      if (!navigator.clipboard?.writeText) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(report.recipe.prompt);
      status.textContent = "프롬프트를 복사했습니다.";
    } catch {
      const prompt = main.querySelector(".recipe-prompt");
      prompt.focus();
      const range = document.createRange(); range.selectNodeContents(prompt);
      const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
      status.textContent = "자동 복사를 사용할 수 없어 텍스트를 선택했습니다. 복사 메뉴를 이용해 주세요.";
    }
  });
}
function renderGuideNote(guide, detail = false, eager = false) {
  const note = guide.noteImage;
  if (!note || note.src !== `assets/insights/${guide.id}.webp`) return "";
  const target = detail ? escape(note.src) : `#post/${encodeURIComponent(guide.id)}`;
  return `<figure class="guide-note-image"><a href="${target}"${detail ? ' target="_blank" rel="noopener"' : ""} aria-label="${escape(guide.title)} · ${detail ? "요약 이미지 크게 보기" : "본문 읽기"}"><img src="${escape(note.src)}" alt="${escape(note.alt)}" width="${note.width}" height="${note.height}" loading="${detail || eager ? "eager" : "lazy"}" decoding="async"></a>${detail ? `<figcaption>${escape(note.caption)} · <a href="${escape(note.src)}" target="_blank" rel="noopener">크게 보기 ↗</a></figcaption>` : ""}</figure>`;
}
// 장면으로 보는 인사이트: 모든 장에 scene(애니메이션 SVG + 정지 webp)이 있으면 장면 플레이어로 표시합니다.
const SCENE_DURATION = 7500;
function guideHasScenes(guide) {
  return guide.sections.length > 1 && guide.sections.every(section => section.scene?.art && section.scene?.still);
}
function sceneMarkup(section, restart) {
  const scene = section.scene;
  // 동작 감소 설정에서는 정지 webp, 그 밖에는 애니메이션 SVG. 주소 뒤 #play-n이 바뀌어야 애니메이션이 처음부터 다시 재생됩니다.
  return `<picture><source media="(prefers-reduced-motion: no-preference)" srcset="${escape(scene.art)}#play-${restart}" type="image/svg+xml"><img src="${escape(scene.still)}" alt="${escape(scene.alt)}" width="${scene.width}" height="${scene.height}" decoding="async"></picture>`;
}
function sceneCaption(section, index, total) {
  const pad = number => String(number).padStart(2, "0");
  return `<p class="eyebrow">${pad(index + 1)} / ${pad(total)} · ${escape(section.label || "장면")}</p><h2>${escape(section.heading)}</h2><p>${escape(section.body)}</p>`;
}
function renderGuideScenes(guide) {
  if (!guideHasScenes(guide)) return "";
  const sections = guide.sections;
  return `<section class="guide-scenes" aria-roledescription="carousel" aria-label="장면으로 보는 요약" data-scenes><div class="guide-scene-stage">${sceneMarkup(sections[0], 0)}</div><div class="guide-scene-caption" aria-live="polite">${sceneCaption(sections[0], 0, sections.length)}</div><div class="guide-scene-controls"><button type="button" class="guide-scene-toggle" data-scene-toggle aria-pressed="false">일시정지</button><ol class="guide-scene-dots">${sections.map((section,index)=>`<li><button type="button" data-scene-go="${index}" aria-label="장면 ${index + 1}: ${escape(section.heading)}"${index === 0 ? ' aria-current="step"' : ""}>${index + 1}</button></li>`).join("")}</ol></div></section>`;
}
function mountGuideScenes(guide) {
  const root = main.querySelector("[data-scenes]");
  if (!root || !guideHasScenes(guide)) return () => {};
  const sections = guide.sections;
  const stage = root.querySelector(".guide-scene-stage");
  const caption = root.querySelector(".guide-scene-caption");
  const toggle = root.querySelector("[data-scene-toggle]");
  const dots = [...root.querySelectorAll("[data-scene-go]")];
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
  let index = 0, restart = 0, timer = 0, paused = Boolean(reduce);
  const show = next => {
    index = (next + sections.length) % sections.length;
    restart += 1;
    stage.innerHTML = sceneMarkup(sections[index], restart);
    caption.innerHTML = sceneCaption(sections[index], index, sections.length);
    dots.forEach((dot, position) => position === index ? dot.setAttribute("aria-current", "step") : dot.removeAttribute("aria-current"));
  };
  const schedule = () => {
    window.clearTimeout(timer);
    if (paused || document.hidden) return;
    timer = window.setTimeout(() => { if (root.isConnected) { show(index + 1); schedule(); } }, SCENE_DURATION);
  };
  const onClick = event => {
    const dot = event.target.closest("[data-scene-go]");
    if (dot) { show(Number(dot.dataset.sceneGo)); schedule(); return; }
    if (event.target.closest("[data-scene-toggle]")) {
      paused = !paused;
      toggle.textContent = paused ? "재생" : "일시정지";
      toggle.setAttribute("aria-pressed", String(paused));
      schedule();
    }
  };
  const onVisibility = () => schedule();
  if (reduce) toggle.hidden = true;
  root.addEventListener("click", onClick);
  document.addEventListener("visibilitychange", onVisibility);
  schedule();
  return () => { window.clearTimeout(timer); root.removeEventListener("click", onClick); document.removeEventListener("visibilitychange", onVisibility); };
}
function bindGuideNoteErrors() {
  main.querySelectorAll(".guide-note-image img").forEach(image => {
    const hideBrokenNote = () => { image.closest("figure").hidden = true; image.closest(".editorial-note")?.classList.remove("has-note"); };
    image.addEventListener("error", hideBrokenNote, { once: true });
    if (image.complete && !image.naturalWidth) hideBrokenNote();
  });
}
function renderLibrary() {
  document.title = "인사이트 모음 — AI 라운지";
  const guideLink = guide => `#post/${encodeURIComponent(guide.id)}`;
  const dateText = date => escape(date.replaceAll("-", "."));
  const stories = guides.map((guide,index)=>`<article class="source-story" aria-labelledby="source-title-${index}"><div class="source-story-cover" data-reveal>${renderSourcePreview(guide,index === 0)}</div><div class="source-story-text" data-reveal><p class="editorial-story-meta"><span>${escape(guide.sourceLabel || "공개 자료")}</span><time datetime="${escape(guide.sourceMonth || guide.date)}">${dateText(guide.sourceMonth || guide.date)}</time></p><h2 id="source-title-${index}"><a href="${guideLink(guide)}">${escape(guide.title)}</a></h2><p class="source-story-deck">${escape(guide.summary)}</p><p class="source-original-title">원자료 · ${escape(guide.sourcePreview?.title || guide.sources[0]?.title || guide.title)}</p><div class="source-story-actions"><a class="editorial-read" href="${guideLink(guide)}">핵심 요약 <span aria-hidden="true">↗</span></a><a class="source-original-link" href="${safeUrl(guide.sources[0]?.url)}" target="_blank" rel="noopener">원문 보기 ↗</a></div></div></article>`).join("");
  main.innerHTML = `<div class="editorial-lounge"><header class="editorial-masthead"><h1>인사이트 모음</h1><p>공개 자료를 읽고 정리하는 개인 프로젝트입니다. <br>대표 표지로 자료를 살펴보고, 상세 페이지에서 핵심 세 가지를 읽습니다.</p></header><section class="source-index" aria-label="원자료와 핵심 요약">${stories || '<p class="empty">첫 인사이트를 준비하고 있습니다.</p>'}</section><div class="editorial-close"><p>AI 라운지</p><span>원자료로 읽기 · 핵심 요약으로 읽기</span></div></div>`;
  bindSourcePreviewErrors();
  bindGuideNoteErrors();
}
function renderSourcePreview(guide, eager = false, label = "") {
  const preview = guide.sourcePreview;
  const title = preview?.title || guide.sources[0]?.title || guide.title;
  const byline = preview?.byline || guide.sourceLabel || "공개 원자료";
  const caption = (preview?.caption || "원자료 제목으로 구성한 안내 표지").replace(/\s*· 원문에서 보기$/, "");
  const image = preview?.src && /^assets\/(?:dental|sources)\/[a-z0-9-]+\.webp$/.test(preview.src);
  const categories = {"ai2027-delegation-2026-10-29":"강의", "dental-ax-workflow-2026-10-29":"공개 사례", "ai-development-principles-2026-10-29":"발표자료", "spec-six-skill-2026-10-30":"스킬 적용", "codebase-brain-2026-12-01":"강의 · 스킬 구조"};
  const index = guides.findIndex(item => item.id === guide.id);
  return `<div class="source-cover-card"><div class="source-cover-header">${label ? `<span class="now-label"><span class="season-dot" aria-hidden="true"></span>${escape(label)}</span>` : "<span>AI 라운지</span>"}${index >= 0 ? `<span>${String(index + 1).padStart(2,"0")}</span>` : ""}</div><figure class="source-preview"><a href="#post/${encodeURIComponent(guide.id)}" aria-label="${escape(guide.title)} · 상세보기"><div class="source-preview-art${image ? " has-image" : ""}">${image ? `<img src="${escape(preview.src)}" width="${preview.width}" height="${preview.height}" alt="${escape(preview.alt)}" loading="${eager ? "eager" : "lazy"}" decoding="async">` : ""}<div class="source-text-cover"${image ? " hidden" : ""}><span>원자료 안내</span><strong>${escape(title)}</strong><small>${escape(byline)}</small><span class="source-cover-arrow" aria-hidden="true">→</span></div></div></a><figcaption>${escape(caption)} · 표지를 눌러 상세보기</figcaption></figure><div class="source-cover-meta"><span class="source-cover-category">${escape(categories[guide.id] || "공개 자료")}</span><strong>${escape(title)}</strong><small>${escape(byline)}</small></div></div>`;
}
function bindSourcePreviewErrors() {
  main.querySelectorAll(".source-preview img").forEach(image => {
    const showTextCover = () => { image.hidden = true; image.parentElement.querySelector(".source-text-cover").hidden = false; image.parentElement.classList.remove("has-image"); image.closest("figure").querySelector("figcaption").textContent = "대표 이미지를 불러오지 못했습니다. 표지를 눌러 상세보기를 열 수 있습니다."; };
    image.addEventListener("error", showTextCover, { once: true });
    if (image.complete && !image.naturalWidth) showTextCover();
  });
}
function renderGuide(guide) {
  document.title = `${guide.title} — AI 라운지`;
  main.innerHTML = `<article class="guide-article"><header class="guide-heading"><a href="#library">← 인사이트 모음</a><p class="eyebrow"><time datetime="${escape(guide.date)}">${escape(guide.date)}</time> · AI 라운지 인사이트</p><h1>${escape(guide.title)}</h1><p class="guide-deck">${escape(guide.summary)}</p><a class="daily-source-link" href="${safeUrl(guide.sources[0]?.url)}" target="_blank" rel="noopener">원자료 보기 ↗</a></header>
    ${renderGuideScenes(guide) || renderGuideNote(guide, true)}
    ${guide.highlights?.length ? `<aside class="guide-highlights" aria-label="핵심 세 줄"><h2>먼저 읽을 세 줄</h2><ul>${guide.highlights.map(line=>`<li>${escape(line)}</li>`).join("")}</ul></aside>` : ""}
    ${guideHasScenes(guide) ? "" : guide.sections.map((section,index)=>`<section class="guide-section"><p class="eyebrow">${String(index+1).padStart(2,"0")} / ${escape(section.label || "INSIGHT")}</p><h2>${escape(section.heading)}</h2><p class="guide-body">${escape(section.body)}</p>${section.takeaway ? `<div class="guide-interpretation"><h3>활용 관점</h3><p>${escape(section.takeaway)}</p></div>` : ""}${section.action ? `<div class="guide-action"><h3>적용 예시</h3><p>${escape(section.action)}</p></div>` : ""}${section.url ? `<a class="daily-source-link" href="${safeUrl(section.url)}" target="_blank" rel="noopener">원자료에서 확인 ↗</a>` : ""}</section>`).join("")}
    <section class="guide-sources"><h2>출처와 읽는 기준</h2>${guide.sourceNote ? `<p>${escape(guide.sourceNote)}</p>` : ""}<ul>${guide.sources.map(source=>`<li><a href="${safeUrl(source.url)}" target="_blank" rel="noopener">${escape(source.title)} ↗</a></li>`).join("")}</ul></section></article>`;
  bindGuideNoteErrors();
  guideScenesCleanup = mountGuideScenes(guide);
}
main.addEventListener("click", event => {
  const button = event.target.closest?.("[data-scroll]");
  if (!button) return;
  const target = document.getElementById(button.dataset.scroll);
  target?.focus({preventScroll: true});
  target?.scrollIntoView({block: "start"});
});
function route() {
  monthlyMotionCleanup();
  monthlyMotionCleanup = () => {};
  editorialMotionCleanup();
  editorialMotionCleanup = () => {};
  guideScenesCleanup();
  guideScenesCleanup = () => {};
  const hash = location.hash.slice(1) || "home";
  document.body.classList.toggle("library-view", hash === "library");
  let selected;
  if (hash.startsWith("post/")) {
    try { const id=decodeURIComponent(hash.slice(5)); selected=issues.find(item=>item.id===id)||dailyReports.find(item=>item.id===id)||guides.find(item=>item.id===id); } catch {}
  }
  const monthPath = hash.startsWith("monthly/");
  const monthMatch = /^monthly\/(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(illustrated-recaps|lecture-slides))?$/.exec(hash);
  const gallery = monthMatch?.[2];
  const galleryKey = gallery === "lecture-slides" ? "lectureSlides" : "illustratedRecaps";
  const issue = selected?.type === "monthly" ? selected : monthMatch
    ? issues.find(item => item.date.startsWith(monthMatch[1]) && (!gallery || item[galleryKey]?.length))
    : undefined;
  const returnToSlide = !gallery && issue && issue === activeGalleryIssue;
  activeGalleryIssue = gallery ? issue : undefined;
  const dailyPath = hash.startsWith("daily/");
  const dailyMatch = dailyPath ? /^daily\/(\d{4}-(?:0[1-9]|1[0-2]))(?:\/(0[1-9]|[12]\d|3[01]))?$/.exec(hash) : null;
  const recent = recentDailyRange();
  const selectedMonth = selected?.type === "daily" && selected.date < recent.start ? selected.date.slice(0, 7) : "";
  const context = dailyContext(dailyMatch?.[1] || selectedMonth);
  const daily = dailyPath ? dailyMatch ? dailyMatch[2] ? context.reports.find(item => item.date === `${dailyMatch[1]}-${dailyMatch[2]}`) : context.reports[0] : undefined : selected || context.reports[0];
  const monthly = hash === "monthly" || monthPath || selected?.type === "monthly";
  const view = monthly ? "monthly" : hash === "library" || selected?.type === "guide" ? "library" : hash === "daily" || dailyPath || selected?.type === "daily" ? "daily" : "home";
  setView(view, Boolean(issue) && !gallery);
  if (view === "home") renderHome();
  else if (hash === "library") renderLibrary();
  else if (selected?.type === "guide") renderGuide(selected);
  else if (hash === "monthly") renderMonthlyArchive();
  else if (issue && gallery === "lecture-slides") renderLectureSlides(issue);
  else if (issue && gallery === "illustrated-recaps") renderIllustratedRecaps(issue);
  else if (issue) renderIssue(issue);
  else if (monthly) renderMissingMonth();
  else renderDaily(daily, context, dailyPath && !daily);
  if (!issue) editorialMotionCleanup = mountEditorialMotion();
  if (returnToSlide) return main.querySelector("[data-lecture-link], [data-recap-link]")?.closest("[data-scene]");
}
fetch("data/posts.json", { cache: "no-cache" }).then(response=>{if(!response.ok) throw new Error("Content unavailable");return response.json();}).then(data=>{
  // Daily reading and monthly presentations are independent views, sharing one content source.
  issues = data.posts.filter(post=>post.type==="monthly").sort((a,b)=>b.date.localeCompare(a.date));
  dailyReports = data.posts.filter(post=>post.type==="daily" && post.published !== false && post.date <= koreanToday()).sort((a,b)=>b.date.localeCompare(a.date));
  guides = data.posts.filter(post=>post.type==="guide" && post.published === true).sort((a,b)=>(b.sourceMonth || b.date.slice(0,7)).localeCompare(a.sourceMonth || a.date.slice(0,7)) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  route();
  window.addEventListener("hashchange", () => {
    const slide = route();
    if (slide) {
      slide.focus({preventScroll: true});
      slide.scrollIntoView({behavior: "instant", block: "start"});
    } else {
      main.focus({preventScroll: true});
      window.scrollTo({top: 0, behavior: "instant"});
    }
  });
}).catch(()=>{
  main.innerHTML='<section class="page-heading"><h1>기록을 불러오지 못했어요.</h1><p>연결을 확인하고 페이지를 새로고침해 주세요.</p><button class="button" id="retry">다시 불러오기</button></section>';
  document.querySelector("#retry").addEventListener("click",()=>location.reload());
});
