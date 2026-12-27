import test from "node:test";
import assert from "node:assert/strict";
import { validateEditions } from "./daily-editions.mjs";
const url = "https://www.anthropic.com/engineering";
const special = { type: "daily", id: "daily-2027-01-01", date: "2027-01-01", published: true,
  coverageDate: "2026-12-31", editionMode: "genie", sections: [{ url }], sources: [{ url }], recipe: { prompt: "검토" } };
const regular = { ...special, editionMode: "choi-genie", sections: [
  ...[1,2,3].map(i => ({url, threadsUrl:"https://www.threads.com/@choi.openai/post/p"+i, threadsPublishedAt:"2026-12-30T15:00:00Z"})),
  {url}, {url}
] };
test("정규판과 특별판은 연도 경계에서도 전날을 집계한다", () => {
  validateEditions([special]); validateEditions([regular]);
  assert.throws(() => validateEditions([{...special, coverageDate: special.date}]));
  assert.throws(() => validateEditions([special, {...special, id:"other"}]), /중복 daily/);
});
test("특별판에 초이 출처, 빈 글, 누락된 출처, 미래 기사를 허용하지 않는다", () => {
  for (const fields of [{sections: regular.sections}, {sections:[]}, {sources:[]}, {sections:[{url,date:special.date}]}, {recipe:null}, {editionMode:undefined}]) {
    assert.throws(() => validateEditions([{ ...special, ...fields }]));
  }
});
test("정규판은 3개 본글과 각 시각, 별도 기사 2건이 필요하다", () => {
  for (const patch of [{threadsUrl:undefined},{threadsUrl:regular.sections[1].threadsUrl},{threadsPublishedAt:"2026-12-31T15:00:00Z"}]) {
    const clone = structuredClone(regular); Object.assign(clone.sections[0],patch);
    assert.throws(() => validateEditions([clone]));
  }
  assert.throws(() => validateEditions([{...regular,sections:regular.sections.slice(0,4)}]));
});
