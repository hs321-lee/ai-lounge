import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import test from "node:test";

const code = await readFile(new URL("../assets/app.js", import.meta.url), "utf8");
const data = JSON.parse(await readFile(new URL("../data/posts.json", import.meta.url), "utf8"));
const actualIssue = data.posts.find(post => post.type === "monthly");
const publicDailies = data.posts.filter(post => post.type === "daily" && post.published !== false);
const fixtureNow = `${publicDailies.map(post => post.date).sort().at(-1)}T00:00:00Z`;

async function open(hash, posts = data.posts, now = fixtureNow) {
  const classes = new Set();
  const listeners = {};
  const stats = { mounts: 0, cleanups: 0, mediaMounts: 0, mediaCleanups: 0 };
  const node = () => ({ innerHTML: "", addEventListener() {}, querySelector() { return null; }, querySelectorAll() { return []; }, focus() {}, scrollIntoView() {} });
  const main = node();
  const nav = node();
  const brand = node();
  const footer = node();
  const document = { title: "", body: { classList: { toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); } } }, querySelector(selector) { return selector === "main" ? main : selector === ".menu-bar nav" ? nav : selector === ".wordmark" ? brand : selector === "footer" ? footer : null; } };
  const location = { hash };
  const window = {
    addEventListener(name, callback) { listeners[name] = callback; },
    scrollTo() {}, matchMedia() { return { matches: true }; },
    MonthlyMotion: { mount() { stats.mounts++; return () => stats.cleanups++; } },
    MonthlyMedia: { mount() { stats.mediaMounts++; return () => stats.mediaCleanups++; } }
  };
  const Clock = class extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return new Date(now).getTime(); } };
  vm.runInNewContext(code, { document, window, location, URL, Date: Clock, fetch: async () => ({ ok: true, json: async () => ({ posts }) }) });
  await new Promise(resolve => setImmediate(resolve));
  return { main, nav, classes, stats, go(next) { location.hash = next; listeners.hashchange(); } };
}

test("월간 탭은 실제 발행 월을 모으고 발표 동작을 시작하지 않는다", async () => {
  const page = await open("#monthly");
  assert.match(page.main.innerHTML, /<h1>함께 보기<\/h1>/);
  assert.match(page.main.innerHTML, /href="#monthly\/2026-10"/);
  assert.doesNotMatch(page.main.innerHTML, /class="monthly-story"/);
  assert(page.classes.has("monthly-archive-view"));
  assert(!page.classes.has("monthly-view"));
  assert.equal(page.stats.mounts, 0);
  assert.match(page.nav.innerHTML, /href="#monthly" aria-current="page">함께 보기<\/a>/);
});

test("선택한 월과 기존 공유 주소가 동일한 발표와 원본 장면을 연다", async () => {
  const canonical = await open("#monthly/2026-10");
  const legacy = await open(`#post/${actualIssue.id}`);
  assert.equal(canonical.main.innerHTML, legacy.main.innerHTML);
  assert(canonical.classes.has("monthly-view"));
  assert(!canonical.classes.has("monthly-archive-view"));
  assert.equal((canonical.main.innerHTML.match(/id="scene-/g) || []).length, actualIssue.sections.length);
  assert.match(canonical.main.innerHTML, /data-jump=/);
  assert.match(canonical.main.innerHTML, /data-media=/);
  assert.match(canonical.main.innerHTML, /class="story-viewer"/);
  assert.match(canonical.main.innerHTML, /href="#monthly"/);
});

test("없는 월·잘못된 월은 최신 발표로 바뀌지 않는다", async () => {
  for (const hash of ["#monthly/2025-12", "#monthly/2026-13", "#monthly/%E0%A4%A", "#monthly/2026-10/extra"]) {
    const page = await open(hash);
    assert.match(page.main.innerHTML, /해당 월의 자료가 없습니다/);
    assert.doesNotMatch(page.main.innerHTML, /class="monthly-story"/);
    assert.equal(page.stats.mounts, 0);
    assert(!page.classes.has("monthly-view"));
  }
});

test("목록은 실제 월만 누적하고 같은 달의 여러 자료도 남긴다", async () => {
  const earlier = { ...actualIssue, id: "monthly-test-earlier", date: "2026-09-30", title: "테스트용 이전 월" };
  const duplicate = { ...actualIssue, id: "monthly-test-same-month", date: "2026-10-01", title: "테스트용 같은 월" };
  const page = await open("#monthly", [...data.posts, earlier, duplicate]);
  assert.match(page.main.innerHTML, /테스트용 이전 월/);
  assert.match(page.main.innerHTML, /테스트용 같은 월/);
  assert.match(page.main.innerHTML, /href="#monthly\/2026-09"/);
  assert.match(page.main.innerHTML, /href="#post\/monthly-test-same-month"/);
  assert(page.main.innerHTML.indexOf(actualIssue.title) < page.main.innerHTML.indexOf(earlier.title));
  page.go("#monthly/2026-10");
  assert.match(page.main.innerHTML, new RegExp(actualIssue.title));
  assert.doesNotMatch(page.main.innerHTML, /<h1>테스트용 같은 월/);
});

test("발표→목록→다른 탭→기존 공유 주소 전환 시 발표 상태를 정리한다", async () => {
  const page = await open("#monthly/2026-10");
  assert.equal(page.stats.mounts, 1);
  page.go("#monthly");
  assert.equal(page.stats.cleanups, 1);
  assert.equal(page.stats.mediaCleanups, 1);
  assert(!page.classes.has("monthly-view"));
  page.go("#daily");
  assert(!page.classes.has("monthly-archive-view"));
  page.go(`#post/${actualIssue.id}`);
  assert.equal(page.stats.mounts, 2);
  assert.equal(page.stats.mediaMounts, 2);
  page.go("#library");
  assert.equal(page.stats.cleanups, 2);
  assert.equal(page.stats.mediaCleanups, 2);
});

test("월간 자료가 없으면 빈 목록을 안내한다", async () => {
  const page = await open("#monthly", data.posts.filter(post => post.type !== "monthly"));
  assert.match(page.main.innerHTML, /첫 월간 자료를 준비하고 있습니다/);
  assert.doesNotMatch(page.main.innerHTML, /undefined/);
  assert.equal(page.stats.mounts, 0);
});

test("네 탭의 이름과 순서는 목록과 발표에서 같고 현재 탭만 달라진다", async () => {
  const page = await open("#home");
  const normalize = html => html.replaceAll(' aria-current="page"', "");
  const navigation = normalize(page.nav.innerHTML);
  assert.deepEqual([...navigation.matchAll(/href="#([^"]+)"/g)].map(match=>match[1]), ["home", "daily", "library", "monthly"]);
  assert.deepEqual([...navigation.matchAll(/>([^<]+)<\/a>/g)].map(match=>match[1]), ["홈", "AI 소식", "인사이트", "함께 보기"]);
  assert.match(page.main.innerHTML, /href="#monthly"/);
  for (const hash of ["#daily", "#library", "#monthly", "#monthly/2026-10"]) {
    page.go(hash);
    assert.equal(normalize(page.nav.innerHTML), navigation);
  }
});

test("월별 표지는 사진 대신 실제 월·제목·목차를 타이포로 표시한다", async () => {
  const page = await open("#monthly");
  assert.match(page.main.innerHTML, /class="monthly-cover"/);
  assert.match(page.main.innerHTML, /class="monthly-cover-month" aria-hidden="true">2026.10/);
  assert.match(page.main.innerHTML, /class="monthly-cover-title" aria-hidden="true">동네 치과의 AX 전환기/);
  assert.match(page.main.innerHTML, /다음 소개 Herdr/);
  assert.doesNotMatch(page.main.innerHTML, /<img|<figure|has-preview/);
  const textOnly = { ...actualIssue, title: "사진 없는 새 월의 긴 제목", sections: [] };
  const fallback = await open("#monthly", [textOnly]);
  assert.match(fallback.main.innerHTML, /사진 없는 새 월의 긴 제목/);
  assert.doesNotMatch(fallback.main.innerHTML, /undefined|<img/);
});

test("치과 원문은 편 번호와 다른 이전 주소를 정확히 연결한다", async () => {
  const originals = ["https://dentaldev.tistory.com/3", "https://dentaldev.tistory.com/4", "https://dentaldev.tistory.com/5", "https://dentaldev.tistory.com/1"];
  const dental = data.posts.find(post => post.id === "dental-ax-workflow-2026-10-29");
  for (const post of [dental, actualIssue]) {
    assert.deepEqual(post.sources.filter(source => source.url.startsWith("https://dentaldev.tistory.com/")).map(source => source.url), originals);
  }
  const page = await open("#monthly/2026-10");
  const noScript = await readFile(new URL("../index.html", import.meta.url), "utf8");
  for (const url of originals) {
    assert(page.main.innerHTML.includes(`href="${url}"`));
    assert(noScript.includes(`href="${url}"`));
  }
  assert.doesNotMatch(JSON.stringify(data), /https:\/\/arca\.live\/b\/aihomelab\/(?:185810092|186115260|186465322)/);
});

test("12월 교육 소개는 시작 화면과 함께 보기 목록에서 발표 자료를 연다", async () => {
  const archive = await open("#monthly");
  assert.match(archive.main.innerHTML, /href="#monthly\/2026-12"/);
  const december = await open("#monthly/2026-12");
  const [cover, ...scenes] = december.main.innerHTML.split(/id="scene-\d+"/);
  assert.match(cover, /AI 스페셜리스트 개발 과정, 이렇게 공부했습니다/);
  assert.match(cover, /설계 과정과 개발 과정/);
  assert.match(cover, /class="seminar-cover-benefits"[\s\S]*최종 인증 혜택/);
  assert.match(cover, /<dt>자격수당<\/dt><dd>월 30만 원<\/dd>/);
  assert.match(cover, /<dt>인사 가점<\/dt><dd>1점<\/dd>/);
  assert.match(cover, /2026년 13차 안내 기준/);
  assert.match(cover, /3시간 코딩 실기와 현업 과제 심사를 모두 통과해 최종 인증/);
  assert.match(cover, /기존 자격수당을 월 30만 원 이상 받고 있다면 일시 대체금 100만 원/);
  assert.equal(scenes.length, 7);
  assert.equal(december.main.innerHTML.match(/ data-scene\b/g).length, scenes.length + 1);
  const [coursePath, schedule, environment, assessment, study, series, closing] =
    scenes.map(scene => scene.split('class="slide-foot"')[0]);
  assert.match(coursePath, /기초부터 현업 적용까지/);
  assert.match(coursePath, /<ol class="slide-course-path">/);
  assert.match(coursePath, /<h3>AI 에센셜<\/h3>\s*<span class="course-path-duration">7일 \(과정 안내 기준\)<\/span>/);
  assert.match(coursePath, /<h3>AI 에센셜 플러스<\/h3>\s*<span class="course-path-duration">3일<\/span>/);
  assert.match(coursePath, /<h3>AI 스페셜리스트 개발 과정<\/h3>\s*<span class="course-path-duration">12일<\/span>/);
  assert.equal(coursePath.match(/<ul class="course-path-keywords">/g).length, 3);
  for (const keyword of ["신경망 학습", "UI·API·DB 작업 분해", "온디바이스 경량화"]) {
    assert.ok(coursePath.includes(`<li>${keyword}</li>`), keyword);
  }
  assert.doesNotMatch(coursePath, /20\d{2}|\d+월/);
  assert.equal(schedule.match(/class="slide-calendar"/g).length, 3);
  for (const month of ["2026년 11월", "2027년 1월", "2027년 2월"]) assert.ok(schedule.includes(`<caption>${month}</caption>`), month);
  assert.match(schedule, /<th scope="col">일<\/th><th scope="col">월<\/th>/);
  assert.match(schedule, /title="인증평가 · 3시간 코딩 실기"><time datetime="2026-11-17"/);
  for (const subject of ["llm", "vision", "on-device", "rag"]) {
    assert.ok(schedule.includes(`<td colspan="2"><span class="calendar-bar calendar-${subject}"`), subject);
  }
  assert.match(schedule, /<td colspan="1"><span class="calendar-bar calendar-data"/);
  assert.match(schedule, /class="calendar-bar calendar-exam" title="인증평가 · 3시간 코딩 실기"/);
  for (const [date, activity] of [
    ["2026-11-18", "현업 과제 계획서 제출"], ["2026-11-24", "현업 과제 계획서 제출"],
    ["2027-01-25", "현업 과제 중간보고"], ["2027-01-29", "현업 과제 중간보고"],
    ["2027-02-15", "현업 과제 1차 심사"], ["2027-02-19", "현업 과제 1차 심사"],
    ["2027-02-22", "현업 과제 최종 심사"], ["2027-02-26", "현업 과제 최종 심사"]
  ]) {
    assert.ok(schedule.includes(`title="${activity}"><time datetime="${date}"`), date);
  }
  assert.match(schedule, /실기와 현업 과제는 병행/);
  for (const date of ["2026-11-18", "2026-11-24"]) {
    assert.ok(december.main.innerHTML.includes(`href="#post/daily-${date}"`));
    assert.ok(december.main.innerHTML.includes(`src="assets/daily/${date}.webp"`));
  }
  assert.match(environment, /개인 ChatGPT·Claude/);
  assert.match(assessment, /가장 큰 관문은 실기였습니다/);
  assert.match(study, /코드는 결국\s+같은 틀이었습니다/);
  assert.match(study, /<p class="slide-emphasis"><mark>그래서 이 틀부터 반복해서 공부했습니다\.<\/mark><\/p>/);
  assert.deepEqual([...study.matchAll(/<h3>([^<]+)<\/h3>/g)].map(([, label]) => label), ["모델", "데이터", "학습 루프"]);
  for (const line of ["class Net(nn.Module):", "def forward(self, x):", "def __getitem__(self, i):", "loss.backward()", "optimizer.step()"]) assert.ok(study.includes(line), line);
  // 오답노트 두 줄은 모델 틀의 forward 칸 안에 들어갑니다.
  assert.match(study, /def forward\(self, x\):<\/code><span>[^<]+<\/span><figure class="slide-code-example">/);
  assert.match(study, /self\.head_dim = <mark>d_out \/\/ num_heads<\/mark>/);
  assert.ok(study.includes("<mark>torch.softmax("));
  assert.doesNotMatch(study, /모의고사|시험 직전 30분/);
  assert.match(environment, /class="slide-recap-figures"/);
  assert.match(environment, /slide-stacked slide-recap-stage/);
  assert.equal(environment.match(/data-media="2-\d+"/g).length, 3);
  for (const [diagram, file] of [["attention", "attention-study"], ["quantization", "quantization-study"], ["rag", "rag-study"]]) {
    assert.ok(environment.includes(`class="recap-stage recap-${diagram}"`), diagram);
    assert.ok(environment.includes(`href="assets/ai-specialist/${file}.webp"`), file);
    assert.ok(environment.includes(`src="assets/ai-specialist/recap-3d-${diagram}.webp"`), `${diagram} 3D still`);
    assert.ok(environment.includes(`data-glb="assets/ai-specialist/recap-3d-${diagram}.glb"`), `${diagram} live 3D model`);
  }
  assert.doesNotMatch(environment, /recap-motion|\.mp4/);
  assert.match(environment, /data-anchor="query"[^>]*>잠들었다</);
  assert.match(environment, />÷ 0\.5 ↓</);
  assert.match(environment, /data-anchor="shelf"[^>]*>문서 검색</);
  assert.match(environment, /문맥에서 관련 있는 단어에 더 큰 비중을 줍니다\./);
  assert.match(environment, /class="slide-gallery-links">\s*<a[^>]+data-lecture-link href="#monthly\/2026-12\/lecture-slides">강의 슬라이드 18장<\/a>\s*<a[^>]+data-recap-link href="#monthly\/2026-12\/illustrated-recaps">실습 복습 그림<\/a>/);
  assert.doesNotMatch(december.main.innerHTML, /어텐션을 코드 흐름으로|영화 추천을 듣다가|개발 과정 핵심 개념/);
  assert.match(series, /예측 모델 하나로는\s+퀀트를 이기기 어렵다/);
  assert.match(series, /퀀트 트레이더들은 시장에 맞춰 거래 알고리즘을 매일 고도화합니다/);
  assert.match(series, /그 전략이 시장 흐름을 다시 바꾸니/);
  assert.match(series, /KDD 주가 예측 논문의 성과는 고정된 데이터에서 확인한 결과/);
  // 오른쪽은 실습 숫자 대신 교수님 설명(고도화 → 시장 변화 → 힘을 잃음)을 도는 3D 순환 장면으로 보여 줍니다.
  assert.doesNotMatch(series, /과거 50거래일|다음 날 시가|수업에서 해 본 예측|slide-dark/);
  assert.match(series, /class="slide-loop"/);
  assert.match(series, /data-glb="assets\/ai-specialist\/recap-3d-market\.glb" data-loop="cycle" data-still-frame="104"/);
  assert.deepEqual([...series.matchAll(/data-anchor="(s[123])"[^>]*>([^<]+)</g)].map(([, anchor, text]) => `${anchor}:${text}`), ["s1:① 알고리즘 고도화", "s2:② 시장 흐름 변화", "s3:③ 좋던 전략도 힘을 잃음"]);
  assert.match(series, /<b>논문 성과<\/b>고정된 데이터에서 확인/);
  assert.doesNotMatch(series, /<blockquote>/);
  assert.doesNotMatch(december.main.innerHTML, /ts_solution\.ipynb/);
  assert.match(closing, /개발 과정 한 장 정리/);
  assert.match(closing, /2년 전엔 전체 흐름을 훑었고, 이번엔 핵심 개념을 코드로 다시 봤습니다/);
  assert.deepEqual([...closing.matchAll(/<h3>([^<]+)<\/h3>/g)].map(([, label]) => label), ["LLM", "Vision", "온디바이스", "Data", "RAG"]);
  for (const term of ["Transformer", "ViT", "지식 증류", "NGCF", "GraphRAG"]) assert.ok(closing.includes(`<li data-term="${term}">${term}</li>`), term);
  // 아래 카드: 위 칸의 개념(CNN·추천 시스템·양자화)이 워치페이스 추천 과제의 칸으로 내려옵니다.
  assert.doesNotMatch(closing, /<dt>|summary-takeaways|data-effect|예측기를 접었습니다|NGCF[^<]*<\/span>/);
  assert.match(closing, /<div class="summary-apply" role="button" tabindex="0" aria-describedby="summary-replay-hint">/);
  assert.doesNotMatch(closing, /apply-before|모델은 막연했습니다/);
  assert.match(closing, /<strong class="apply-title">워치페이스 추천<\/strong>/);
  assert.deepEqual([...closing.matchAll(/class="apply-slot" data-term="([^"]+)"/g)].map(([, term]) => term), ["CNN", "추천 시스템", "양자화"]);
  assert.match(closing, /즐겨찾기 프리뷰\(서드파티 포함\)/);
  assert.match(closing, /<mark>막연했던 모델이 무엇인지 알게 되니, 이제 AI로 쉽게 만들 수 있습니다\.<\/mark>/);
  assert.match(closing, /<svg class="summary-links" aria-hidden="true" data-from="어텐션" data-to="ViT">/);
  assert.doesNotMatch(closing, /Watch Face Picker|사내/);
  assert.match(closing, /<svg class="summary-links"/);
  assert.doesNotMatch(closing, /병재님|Qwen/);
  assert.doesNotMatch(december.main.innerHTML, /data-next-token/);
  assert.doesNotMatch(december.main.innerHTML, /발표 메모|class="slide-notes"/);
  assert.equal(december.main.innerHTML.match(/class="slide-nav"/g).length, scenes.length+1);
  // 표지를 포함한 모든 장의 이동 버튼은 같은 하단 영역에 있습니다.
  assert.equal(december.main.innerHTML.match(/<div class="slide-foot"><nav class="slide-nav"/g).length, scenes.length+1);
  assert.match(december.main.innerHTML, /발표에 사용한 수업·복습 자료/);
  assert.equal(december.main.innerHTML.match(/class="course-source-jump"/g).length, scenes.length);
  assert.doesNotMatch(december.main.innerHTML, /arxiv\.org|jalammar\.github\.io/);
  assert.doesNotMatch(december.main.innerHTML, /PUBLIC CASE STUDY|제보|기출|복원/);
});

test("실습 복습 그림은 라운지 내부 페이지에서 날짜 순 바둑판으로 본다", async () => {
  const route = "#monthly/2026-12/illustrated-recaps";
  const base = "#monthly/2026-12";
  const gallery = await open(route);
  assert.match(gallery.main.innerHTML, /<h1>그림으로 보는 AI 실습<\/h1>/);
  assert.match(gallery.main.innerHTML, /href="#monthly\/2026-12">← 발표 자료로 돌아가기/);
  assert.match(gallery.nav.innerHTML, /href="#monthly" aria-current="page"/);
  assert(!gallery.classes.has("monthly-view"));
  assert.equal(gallery.stats.mounts, 0);
  assert.equal(gallery.stats.mediaMounts, 1);
  // 그림만 날짜 순 바둑판으로: 14장, 화면에 보이는 설명·과목 제목 없음
  assert.match(gallery.main.innerHTML, /<ol class="recap-grid">/);
  const images = [...gallery.main.innerHTML.matchAll(/<img src="(assets\/ai-specialist\/[^"]+\.webp)"/g)].map(([, src]) => src);
  assert.equal(images.length, 14);
  assert.equal(new Set(images).size, 14);
  for (const name of ["attention-study", "next-token", "image-classification", "model-pruning", "recommendation", "document-search", "rag-evaluation"]) assert.ok(images.includes(`assets/ai-specialist/${name}.webp`), name);
  assert.equal(images[0], "assets/ai-specialist/attention-study.webp");
  assert.equal(images.at(-1), "assets/ai-specialist/rag-evaluation.webp");
  const article = gallery.main.innerHTML.split("<dialog")[0];
  assert.doesNotMatch(article, /<h2|<h3|<figcaption|recap-page-copy|recap-page-topics/);
  assert.doesNotMatch(gallery.main.innerHTML, /실습에서 막혔던 부분을 그림으로 정리했습니다/);
  assert.equal([...gallery.main.innerHTML.matchAll(/loading="lazy"/g)].length, 10);
  assert.doesNotMatch(gallery.main.innerHTML, /data-slide-to|href="https?:/);
  const privateName = new RegExp(["\\bAI", "S\\b"].join("-"), "i");
  assert.doesNotMatch(gallery.main.innerHTML, privateName);
  const monthly = data.posts.find(post => post.id === "monthly-2026-12");
  assert.doesNotMatch(JSON.stringify(monthly), privateName);
  gallery.go(base);
  assert.equal(gallery.stats.mediaCleanups, 1);
  assert.match(gallery.main.innerHTML, /막힌 실습을 그림으로 풀었습니다/);
  assert.doesNotMatch(gallery.main.innerHTML, privateName);
  const missing = await open("#monthly/2026-10/illustrated-recaps");
  assert.match(missing.main.innerHTML, /해당 월의 자료가 없습니다/);
});

test("강의 원본은 9일 동안 날짜별 2장씩 보며 월간 발표로 돌아간다", async () => {
  const gallery = await open("#monthly/2026-12/lecture-slides");
  const html = gallery.main.innerHTML;
  assert.match(html, /<h1>9일의 강의 슬라이드<\/h1>/);
  const days = [...html.matchAll(/<section class="lecture-day" id="lecture-(2026-11-\d{2})"([\s\S]*?)<\/section>/g)];
  assert.deepEqual(days.map(([, date, day]) => [date.slice(-2), [...day.matchAll(/<img /g)].length]),
    ["02", "03", "04", "05", "09", "10", "11", "12", "13"].map(date => [date, 2]));
  for (const [, date] of days) assert.ok(html.includes(`data-scroll="lecture-${date}"`));
  assert.equal([...html.matchAll(/loading="lazy"/g)].length, 16);
  assert.match(html, /data-viewer-prev/);
  assert.doesNotMatch(html, /https?:|\bAI-S\b/i);
  assert(!gallery.classes.has("monthly-view"));
  assert.equal(gallery.stats.mediaMounts, 1);
  gallery.go("#monthly/2026-12");
  assert.equal(gallery.stats.mediaCleanups, 1);
  assert.match(gallery.main.innerHTML, /막힌 실습을 그림으로 풀었습니다/);
  const missing = await open("#monthly/2026-10/lecture-slides");
  assert.match(missing.main.innerHTML, /해당 월의 자료가 없습니다/);
});

test("4편은 후속 소개 한 장에서 기존 인사이트와 원문으로 연결한다", async () => {
  const followups = actualIssue.sections.filter(section => section.insightId !== undefined);
  assert.equal(followups.length, 1);
  assert.equal(followups[0].part, "4편 · 후속 소개");
  assert.equal(followups[0].insightId, "dental-ax-workflow-2026-10-29");
  assert.equal(followups[0].url, "https://dentaldev.tistory.com/1");
  const sceneIndex = actualIssue.sections.indexOf(followups[0]);
  assert.equal(actualIssue.sections[sceneIndex + 1].part, "다음 소개");
  const page = await open("#monthly/2026-10");
  const scene = page.main.innerHTML.split(`id="scene-${sceneIndex}"`)[1].split('</section>')[0];
  assert.match(scene, /href="#post\/dental-ax-workflow-2026-10-29">인사이트 보기/);
  assert.match(scene, /href="https:\/\/dentaldev\.tistory\.com\/1" target="_blank" rel="noopener">원문 보기/);
  page.go("#post/dental-ax-workflow-2026-10-29");
  assert.match(page.main.innerHTML, /4편 부록/);
  assert(!page.classes.has("monthly-view"));
  assert.equal(page.stats.cleanups, 1);
  const invalid = structuredClone(actualIssue);
  invalid.sections[sceneIndex].insightId = "unpublished-or-missing";
  const fallback = await open("#monthly/2026-10", data.posts.map(post => post.id === actualIssue.id ? invalid : post));
  assert.doesNotMatch(fallback.main.innerHTML, /href="#post\/unpublished-or-missing"/);
});

test("홈과 인사이트 대표 표지는 상세 글을 열고 원문 버튼은 별도로 남긴다", async () => {
  const published = data.posts.filter(post => post.type === "guide" && post.published);
  for (const hash of ["#home", "#library"]) {
    const page = await open(hash);
    const covers = [...page.main.innerHTML.matchAll(/<figure class="source-preview"><a ([^>]+)>/g)];
    assert.equal(covers.length, hash === "#home" ? Math.min(3, published.length) : published.length);
    for (const [, attributes] of covers) {
      assert.match(attributes, /href="#post\/[^"]+"/);
      assert.match(attributes, /aria-label="[^"]+ · 상세보기"/);
      assert.doesNotMatch(attributes, /target=|https:/);
    }
    assert.doesNotMatch(page.main.innerHTML, /· 원문에서 보기/);
    for (const guide of published) {
      if (hash === "#library") assert(page.main.innerHTML.includes(`href="#post/${guide.id}"`));
      if (hash === "#library" || guide.id === "ai2027-delegation-2026-10-29") {
        assert(page.main.innerHTML.includes(`href="${guide.sources[0].url}" target="_blank" rel="noopener"`));
      }
    }
  }
});

test("모든 날짜의 선택값·목차 대상·확대 이미지가 실제 기록과 연결된다", async () => {
  const reports = publicDailies;
  for (const report of reports) {
    const page = await open(`#post/${report.id}`);
    const expectedLink = report.date < new Date(new Date(fixtureNow).getTime() - 9 * 86400000).toISOString().slice(0, 10) ? `#daily/${report.date.slice(0, 7)}/${report.date.slice(8)}` : `#post/${report.id}`;
    assert(page.main.innerHTML.includes(`href="${expectedLink}" aria-current="page"`));
    assert.equal(page.main.innerHTML.match(/aria-current="page"/g)?.length, 1);
    for (const [, target] of page.main.innerHTML.matchAll(/data-scroll="([^"]+)"/g)) {
      assert(page.main.innerHTML.includes(`id="${target}"`), `${report.id}: ${target}`);
    }
    if (report.editionKind === "practice-note") {
      assert.match(page.main.innerHTML, /class="daily-practice-summary"/);
      assert.match(page.main.innerHTML, /활용 노트/);
      assert.equal(report.highlights.length, 3);
      assert(report.sources.length > 0);
      assert(report.recipe?.prompt);
    }
    assert(report.coverImage, `${report.id}: every daily requires its cover`);
    assert.match(page.main.innerHTML, /class="daily-cover"/);
    assert(page.main.innerHTML.includes(`href="assets/daily/${report.date}.webp" target="_blank" rel="noopener"`));
    assert.equal(page.main.innerHTML.includes('class="daily-columns has-radar"'), Boolean(report.radar?.length));
    assert.match(page.main.innerHTML, /class="copy-prompt">프롬프트 복사/);
  }
});

test("각 화면의 내부 글 링크는 공개된 글로 연결되고 외부 링크는 새 탭을 명시한다", async () => {
  const publicPosts = data.posts.filter(post => post.published !== false && (post.type !== "guide" || post.published));
  for (const hash of ["#home", "#library", "#monthly", ...publicPosts.map(post => `#post/${post.id}`)]) {
    const page = await open(hash);
    for (const [, attributes] of page.main.innerHTML.matchAll(/<a\b([^>]+)>/g)) {
      const href = attributes.match(/href="([^"]+)"/)?.[1];
      if (href?.startsWith("#post/")) {
        assert(publicPosts.some(post => post.id === decodeURIComponent(href.slice(6))), `${hash}: ${href}`);
        assert.doesNotMatch(attributes, /target="_blank"/);
      }
      if (href?.startsWith("https:")) {
        assert.match(attributes, /target="_blank"/);
        assert.match(attributes, /rel="noopener"/);
      }
    }
  }
});


const fixtureDaily = date => ({ ...data.posts.find(post => post.type === "daily"), id: `daily-${date}`, date, title: `테스트 ${date}`, coverImage: undefined });
const datedFixtures = ["2026-10-01", "2026-10-22", "2026-10-23", "2026-10-31", "2026-11-01", "2026-11-02"].map(fixtureDaily);
const dateStrip = page => page.main.innerHTML.match(/<nav class="daily-dates"[^>]*>([\s\S]*?)<\/nav>/)?.[1] || "";
// 운영 단계 안내와 기사 안의 실제 제품 출시 단계를 구분한다.
const dailyOperationChrome = html => [
  ...html.matchAll(/<header class="editorial-masthead daily-page-head">[\s\S]*?<\/header>/g),
  ...html.matchAll(/<div class="daily-edition-meta">[\s\S]*?<\/div>/g),
  ...html.matchAll(/<p class="daily-period">[\s\S]*?<\/p>/g)
].map(match => match[0]).join("\n");

test("최근 10일은 한국 날짜 기준 오늘을 포함하고 미래·이전 기록을 제외한다", async () => {
  const page = await open("#daily", datedFixtures, "2026-11-01T00:00:00Z");
  const dates = dateStrip(page);
  for (const date of ["2026-10-23", "2026-10-31", "2026-11-01"]) assert(dates.includes(`#post/daily-${date}`));
  for (const date of ["2026-10-01", "2026-10-22", "2026-11-02"]) assert(!dates.includes(`#post/daily-${date}`));
  assert.match(page.main.innerHTML, /최근 10일/);
  assert.match(page.main.innerHTML, /2026.10.23 — 2026.11.01/);
  assert.match(page.main.innerHTML, /href="#daily\/2026-10"/);
  assert.doesNotMatch(dailyOperationChrome(page.main.innerHTML), /베타|beta|BETA|정식 운영/);
  const beforeMidnight = await open("#daily", datedFixtures, "2026-10-31T14:59:59Z");
  assert(dateStrip(beforeMidnight).includes("#post/daily-2026-10-22"));
  assert(!dateStrip(beforeMidnight).includes("#post/daily-2026-11-01"));
  const afterMidnight = await open("#daily", datedFixtures, "2026-10-31T15:00:00Z");
  assert(dateStrip(afterMidnight).includes("#post/daily-2026-11-01"));
  assert(!dateStrip(afterMidnight).includes("#post/daily-2026-10-22"));
});

test("월별 보관함은 최근 범위와 겹쳐도 해당 월 전체를 남기고 선택·페이저 범위를 유지한다", async () => {
  const page = await open("#daily/2026-10", datedFixtures, "2026-11-01T00:00:00Z");
  assert.match(page.main.innerHTML, /2026년 10월 전체 · 4편/);
  for (const day of ["01", "22", "23", "31"]) assert(dateStrip(page).includes(`#daily/2026-10/${day}`));
  assert(!dateStrip(page).includes("2026-11"));
  page.go("#daily/2026-10/23");
  assert.match(page.main.innerHTML, /href="#daily\/2026-10\/23" aria-current="page"/);
  assert.match(page.main.innerHTML, /href="#daily\/2026-10\/22" rel="prev"/);
  assert.match(page.main.innerHTML, /href="#daily\/2026-10\/31" rel="next"/);
  page.go("#daily");
  assert.match(page.main.innerHTML, /href="#post\/daily-2026-11-01" aria-current="page"/);
  assert(!dateStrip(page).includes("2026-10-01"));
});

test("이전 공유 주소는 해당 월에서 선택되고 없는 월·날짜는 최신으로 바뀌지 않는다", async () => {
  const old = await open("#post/daily-2026-10-01", datedFixtures, "2026-11-01T00:00:00Z");
  assert.match(old.main.innerHTML, /href="#daily\/2026-10\/01" aria-current="page"/);
  for (const path of ["2026-09", "2026-13", "2026-10/32", "2026-10/02", "2026-11/02", "%E0%A4%A", "2026-10/01/extra"]) {
    const page = await open(`#daily/${path}`, datedFixtures, "2026-11-01T00:00:00Z");
    assert.match(page.main.innerHTML, /해당 날짜의 AI 소식이 없습니다/);
    assert.doesNotMatch(page.main.innerHTML, /class="daily-edition"/);
  }
  const empty = await open("#daily", [fixtureDaily("2026-10-01")]);
  assert.match(empty.main.innerHTML, /최근 10일 동안 발행한 AI 소식이 없습니다/);
  assert.doesNotMatch(empty.main.innerHTML, /class="daily-edition"/);
  assert.match(empty.main.innerHTML, /href="#daily\/2026-10"/);
});


test("활용 노트도 날짜별 그림과 핵심 요약·출처·복사 프롬프트를 표시한다", async () => {
  const note = { ...fixtureDaily("2026-10-01"), editionKind: "practice-note", coverImage: { src: "assets/daily/2026-10-01.webp", date: "2026-10-01", alt: "이날의 핵심 그림", width: 100, height: 150 }, highlights: ["첫 번째 요약", "두 번째 요약", "세 번째 요약"], radar: [] };
  const page = await open("#daily/2026-10/01", [note]);
  assert.match(page.main.innerHTML, /활용 노트/);
  assert.match(page.main.innerHTML, /class="daily-practice-summary"/);
  for (const line of note.highlights) assert(page.main.innerHTML.includes(line));
  assert.match(page.main.innerHTML, /class="copy-prompt">프롬프트 복사/);
  assert.match(page.main.innerHTML, /원문과 참고 자료/);
  assert.match(page.main.innerHTML, /class="daily-cover"/);
  assert.match(page.main.innerHTML, /href="assets\/daily\/2026-10-01\.webp"/);
});


test("운영 단계 안내를 제거하고 모든 AI 소식에서 중립적인 활용 노트 명칭을 쓴다", async () => {
  for (const hash of ["#daily", "#daily/2026-10", ...publicDailies.map(post => `#post/${post.id}`)]) {
    const page = await open(hash);
    assert.doesNotMatch(dailyOperationChrome(page.main.innerHTML), /베타|beta|BETA|정식 운영/);
    assert.doesNotMatch(page.main.innerHTML, /class="daily-operation"|10월 1[~–-]20|활용 노트 20편/);
  }
  const notes = publicDailies.filter(post => post.editionKind === "practice-note");
  const october = Array.from({ length: 20 }, (_, i) => "2026-10-" + String(i+1).padStart(2, "0"));
  assert.deepEqual(notes.map(post => post.date).sort(), [...october, "2026-12-23"]);
});

test("제품 베타 소식은 보존하면서 운영 단계 안내는 계속 차단한다", async () => {
  const article = { ...fixtureDaily("2026-11-01"), title: "제품 Beta 출시", summary: "실제 제품의 베타 제공 조건입니다." };
  const page = await open("#daily", [article], "2026-11-01T00:00:00Z");
  assert.match(page.main.innerHTML, /제품 Beta 출시/);
  assert.match(page.main.innerHTML, /실제 제품의 베타 제공 조건입니다/);
  assert.doesNotMatch(dailyOperationChrome(page.main.innerHTML), /베타|beta|BETA|정식 운영/);
  for (const [before, after] of [
    ["<h1>AI 소식</h1>", "<h1>AI 소식 베타</h1>"],
    ["<span>이날의 핵심</span>", "<span>정식 운영</span>"],
    ["<p class=\"daily-period\">최근 10일", "<p class=\"daily-period\">BETA 최근 10일"]
  ]) {
    assert(page.main.innerHTML.includes(before), `운영 안내 검증 대상: ${before}`);
    const forbidden = page.main.innerHTML.replace(before, after);
    assert.throws(() => assert.doesNotMatch(dailyOperationChrome(forbidden), /베타|beta|BETA|정식 운영/), assert.AssertionError);
  }
});

test("미완성 비공개 daily는 목록·보관함·직접 주소에 노출하지 않는다", async () => {
  const draft = { ...fixtureDaily("2026-10-01"), title: "미완성 비공개 노트", published: false };
  const visible = fixtureDaily("2026-11-01");
  for (const hash of ["#daily", "#daily/2026-10", `#post/${draft.id}`]) {
    const page = await open(hash, [visible, draft]);
    assert.doesNotMatch(page.main.innerHTML, /미완성 비공개 노트/);
    assert(!dateStrip(page).includes("2026-10/01"));
  }
});

test("장면 인사이트는 장면 플레이어로 열리고 긴 본문 장을 반복하지 않는다", async () => {
  const guide = data.posts.find(post => post.type === "guide" && post.published && post.sections.every(section => section.scene));
  assert(guide, "장면 인사이트 필요");
  const page = await open(`#post/${guide.id}`);
  assert.match(page.main.innerHTML, /data-scenes/);
  assert.equal((page.main.innerHTML.match(/data-scene-go=/g) || []).length, guide.sections.length);
  assert.match(page.main.innerHTML, new RegExp(`srcset="${guide.sections[0].scene.art}#play-0"`));
  assert.match(page.main.innerHTML, new RegExp(`src="${guide.sections[0].scene.still}"`));
  assert.doesNotMatch(page.main.innerHTML, /class="guide-section"/);
});

test("12월 27일 기준 최근 10일의 날짜별 소개와 원문, 보충판을 구분한다", async () => {
  const now = "2026-12-27T00:00:00Z";
  const current = await open("#daily", data.posts, now);
  assert.match(current.main.innerHTML, /지니 특별판 · 집계 12.26/);
  const dates = dateStrip(current);
  for (let day = 18; day <= 27; day++) {
    assert(dates.includes("#post/daily-2026-12-" + day));
    const page = await open("#daily/2026-12/" + day, data.posts, now);
    const html = page.main.innerHTML;
    assert(html.includes("assets/daily/2026-12-" + day + ".webp"));
    assert(html.includes("프롬프트 복사"));
    assert(!html.includes("초이 원문"));
    if (day === 23) {
      assert(html.includes("지니 보충판 · 기준 12.22 · 12.27 작성"));
      assert(html.includes("아침 브리핑 원문을 확인할 수 없어"));
      assert(!html.includes("12.27 복구"));
    } else if (day < 27) {
      assert(html.includes("지니 특별판 · 집계 12." + (day-1) + " · 12.27 복구"));
    }
  }
  assert(!dates.includes("#post/daily-2026-12-17"));
});
