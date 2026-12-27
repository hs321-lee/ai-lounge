import assert from "node:assert/strict";

function publicUrl(value) {
  const url = new URL(value);
  assert.ok(url.protocol === "https:" && !url.username && !url.password && url.hostname !== "example.com", "실제 공개 HTTPS 원문 필요");
  return url;
}
const threads = /^(?:www\.)?threads\.(?:com|net)$/;

export function validateEditions(posts) {
  const dates = new Set();
  for (const post of posts.filter(p => p.type === "daily")) {
    const { date, id, coverageDate, editionMode, sections } = post;
    assert(!dates.has(date), `중복 daily 날짜: ${date}`);
    dates.add(date);
    assert.equal(id, "daily-" + date, "발행일과 ID 불일치");
    if (post.published === false || (date < "2026-12-18" && editionMode === undefined)) continue;

    assert.equal(post.published, true, "신규 공개판은 published 명시 필요");
    assert(["genie", "choi-genie"].includes(editionMode), "판형 필요");
    const previous = new Date(date + "T00:00:00Z");
    previous.setUTCDate(previous.getUTCDate() - 1);
    assert.equal(coverageDate, previous.toISOString().slice(0, 10), "집계일은 발행 전날");
    if (post.supplementOn !== undefined) {
      assert(editionMode === "genie" && post.editionKind === "practice-note" && post.restoredOn === undefined,
        "보충판은 복구판과 구분");
      assert(/^\d{4}-\d{2}-\d{2}$/.test(post.supplementOn) && post.supplementOn >= date &&
        new Date(post.supplementOn).toISOString().slice(0, 10) === post.supplementOn, "보충판 작성일 오류");
    }
    if (post.restoredOn !== undefined) {
      assert(/^\d{4}-\d{2}-\d{2}$/.test(post.restoredOn) && post.restoredOn >= date &&
        new Date(post.restoredOn).toISOString().slice(0, 10) === post.restoredOn, "복구일 오류");
    }
    assert(post.recipe?.prompt?.trim(), "활용 프롬프트 필요");
    const regular = editionMode === "choi-genie";
    assert(regular ? sections.length === 5 : sections.length >= 1 && sections.length <= 5, "기사 수 오류");
    const originals = new Set();
    for (const [i, section] of sections.entries()) {
      const source = publicUrl(section.url);
      assert(!threads.test(source.hostname) && post.sources.some(s => s.url === section.url), "기사별 독립 원문 필요");
      assert(!section.date || section.date <= coverageDate, "집계일 이후 출처");
      if (regular && i < 3) {
        const link = publicUrl(section.threadsUrl);
        assert(threads.test(link.hostname) && /^\/@choi\.openai\/post\/[\w-]+\/?$/.test(link.pathname), "초이 본글 링크 필요");
        const key = link.pathname.replace(/\/$/, "");
        assert(!originals.has(key), "중복 초이 원문");
        originals.add(key);
        const time = Date.parse(section.threadsPublishedAt);
        assert(/T.*(Z|[+-]\d{2}:\d{2})$/.test(section.threadsPublishedAt) && Number.isFinite(time) &&
          new Date(time + 9 * 3600000).toISOString().slice(0,10) === coverageDate, "초이 집계 시각 오류");
      } else {
        assert(section.threadsUrl === undefined && section.threadsPublishedAt === undefined && !/초이/.test(section.label || ""), "지니 기사에 초이 표시 금지");
      }
    }
    if (!regular) assert(post.sources.every(s => !threads.test(publicUrl(s.url).hostname)), "특별판은 독립 원문만 사용");
  }
}
