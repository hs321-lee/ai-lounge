"use strict";
// Progressive enhancement: every scene is visible without this script.
// Adds a one-time rise when a scene enters, a progress rail, and ←/→ scene navigation.
// 발표(seminar-deck)에서는 슬라이드에 들어올 때마다 그 장의 모션을 한 번 재생합니다(style.css '슬라이드 전환').

// 글자를 한 자씩 감싸되 단어째 묶어 줄바꿈(keep-all)을 지킵니다. 읽기 프로그램에는 원래 문장으로 읽힙니다.
function splitChars(element) {
  const text = element.textContent;
  element.setAttribute("aria-label", text.replace(/\s+/g, " ").trim());
  element.textContent = "";
  let index = 0;
  for (const part of text.split(/(\s+)/)) {
    if (!part) continue;
    if (/^\s+$/.test(part)) { element.append(part); continue; }
    const word = document.createElement("span");
    word.className = "m-word";
    word.setAttribute("aria-hidden", "true");
    for (const character of part) {
      const span = document.createElement("span");
      span.className = "m-char";
      span.style.setProperty("--i", index++);
      span.append(weightLayers(character));
      word.append(span);
    }
    element.append(word);
  }
}
// 가늘게 → 굵게: 글자 굵기를 직접 바꾸면 매 프레임 줄 배치를 다시 계산해 무겁습니다.
// 굵은 글자(자리 차지)와 같은 글자의 가는 겹침을 두고 투명도만 바꿔 같은 변화를 보여 줍니다.
function weightLayers(text) {
  const layers = document.createDocumentFragment();
  const bold = document.createElement("span");
  bold.className = "m-b";
  bold.textContent = text;
  const thin = document.createElement("span");
  thin.className = "m-t";
  thin.setAttribute("aria-hidden", "true");
  thin.textContent = text;
  layers.append(bold, thin);
  return layers;
}
// "A → B → C" 문장을 단계와 화살표로 나눕니다. 문구는 그대로입니다.
function splitSteps(element) {
  const parts = element.textContent.split(" → ");
  if (parts.length < 2) return;
  element.textContent = "";
  parts.forEach((part, index) => {
    if (index) {
      const arrow = document.createElement("span");
      arrow.className = "m-arrow";
      arrow.style.setProperty("--i", index);
      arrow.textContent = "→";
      element.append(" ", arrow, " ");
    }
    const step = document.createElement("span");
    step.className = "m-step";
    step.style.setProperty("--i", index);
    step.textContent = part;
    element.append(step);
  });
}
// 마무리 장의 개념 연결선: 두 칩의 위쪽 가운데를 잇는 곡선을 실제 배치에서 계산합니다.
// (변형 애니메이션 중에도 흔들리지 않게 offsetLeft/Top으로 잽니다.)
function offsetWithin(node, container) {
  let x = 0, y = 0;
  for (let el = node; el && el !== container; el = el.offsetParent) { x += el.offsetLeft; y += el.offsetTop; }
  return { x, y, w: node.offsetWidth, h: node.offsetHeight };
}
// 흩어진 자리: 칩마다 정해진(매번 같은) 무작위 지점을 장 전체에서 골라, 거기서 제자리까지 곡선으로 날아오게 합니다.
const unit = seed => { const x = Math.sin(seed * 12.9898) * 43758.5453; return x - Math.floor(x); };
function scatterSummary(summary) {
  const { offsetWidth: width, offsetHeight: height } = summary;
  summary.querySelectorAll(".summary-areas li[data-term]").forEach((chip, i) => {
    const at = offsetWithin(chip, summary);
    const tx = unit(i + 1) * width * 1.05 - width * 0.025;
    const ty = -height * 0.95 + unit(i + 31) * height * 1.75;
    const sx = tx - at.x, sy = ty - at.y;
    const bend = (unit(i + 61) - 0.5) * 0.6;   // 곡선: 이동 방향에 수직으로 휘는 정도
    chip.style.setProperty("--sx", `${Math.round(sx)}px`);
    chip.style.setProperty("--sy", `${Math.round(sy)}px`);
    chip.style.setProperty("--cx", `${Math.round(sx * 0.35 - sy * bend)}px`);
    chip.style.setProperty("--cy", `${Math.round(sy * 0.35 + sx * bend)}px`);
    chip.style.setProperty("--dx", `${Math.round((unit(i + 91) - 0.5) * 50)}px`);
    chip.style.setProperty("--dy", `${Math.round((unit(i + 121) - 0.5) * 40)}px`);
    chip.style.setProperty("--sr", `${Math.round((unit(i + 151) - 0.5) * 80)}deg`);
    chip.style.setProperty("--ss", (0.85 + unit(i + 181) * 0.55).toFixed(2));
    chip.style.setProperty("--land", `${(unit(i + 211) * 0.45).toFixed(2)}s`);
  });
}
// 칩 찾기: 위 다섯 칸에서 개념 이름으로
const chipOf = (summary, term) => [...summary.querySelectorAll(".summary-areas li[data-term]")].find(chip => chip.dataset.term === term);
// 아래 카드의 빈칸(CNN·추천 시스템·양자화)이 위 칸의 같은 칩 자리에서 출발해 내려오도록 거리를 잽니다.
function aimApplySlots(summary) {
  summary.querySelectorAll(".summary-apply .apply-slot[data-term]").forEach((slot, index) => {
    const chip = chipOf(summary, slot.dataset.term);
    if (!chip) return;
    chip.classList.add("is-source");
    chip.style.setProperty("--o", index);
    const from = offsetWithin(chip, summary), to = offsetWithin(slot, summary);
    slot.style.setProperty("--fx", `${Math.round(from.x + from.w / 2 - (to.x + to.w / 2))}px`);
    slot.style.setProperty("--fy", `${Math.round(from.y - to.y)}px`);
    slot.style.setProperty("--o", index);
  });
}
function drawSummaryLinks(summary) {
  scatterSummary(summary);
  aimApplySlots(summary);
  const svg = summary.querySelector(".summary-links");
  if (!svg) return;
  const { offsetWidth: width, offsetHeight: height } = summary;
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.replaceChildren();
  summary.querySelectorAll(".summary-link-dot").forEach(dot => dot.remove());
  const from = chipOf(summary, svg.dataset.from), to = chipOf(summary, svg.dataset.to);
  if (!from || !to) return;
  from.classList.add("is-linked");
  to.classList.add("is-linked", "is-link-end");
  to.closest(".summary-areas>li")?.classList.add("is-link-col");
  const a = offsetWithin(from, summary), b = offsetWithin(to, summary);
  const x1 = a.x + a.w / 2, y1 = a.y, x2 = b.x + b.w / 2, y2 = b.y;
  const lift = Math.max(36, Math.abs(x2 - x1) * 0.35);
  const d = `M${x1.toFixed(1)} ${y1.toFixed(1)} C${x1.toFixed(1)} ${(y1 - lift).toFixed(1)} ${x2.toFixed(1)} ${(y2 - lift).toFixed(1)} ${x2.toFixed(1)} ${(y2 - 3).toFixed(1)}`;
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", d);
  path.setAttribute("class", "summary-link-line");
  svg.append(path);
  path.style.setProperty("--len", Math.ceil(path.getTotalLength()));
  // 선을 따라 흐르는 빛 점 (CSS offset-path)
  const dot = document.createElement("span");
  dot.className = "summary-link-dot";
  dot.setAttribute("aria-hidden", "true");
  dot.style.offsetPath = `path("${d}")`;
  summary.append(dot);
}
function prepareSlides(story) {
  story.querySelectorAll(".story-cover h1, .slide-recap-stage h2").forEach(splitChars);
  story.querySelectorAll(".slide-copy .slide-body").forEach(splitSteps);
  story.querySelectorAll(".slide-dark .slide-copy h2").forEach(heading => {
    const lines = heading.textContent.split("\n");
    heading.setAttribute("aria-label", lines.join(" "));
    heading.textContent = "";
    lines.forEach((line, index) => {
      const span = document.createElement("span");
      span.className = "m-line";
      span.setAttribute("aria-hidden", "true");
      span.style.setProperty("--i", index);
      span.textContent = line;
      heading.append(span);
    });
  });
  const index = (selector, scope = story, name = "--i") => scope.querySelectorAll(selector).forEach((node, i) => node.style.setProperty(name, i));
  story.querySelectorAll(".slide-schedule").forEach(schedule => {
    index(".calendar-bar", schedule);
    schedule.style.setProperty("--bars", schedule.querySelectorAll(".calendar-bar").length);
  });
  story.querySelectorAll(".slide-code").forEach(code => index("mark", code));
  story.querySelectorAll(".slide-course-path>li").forEach((course, i) => { course.style.setProperty("--c", i); index(".course-path-keywords li", course); });
  story.querySelectorAll(".recap-figure").forEach((figure, i) => figure.style.setProperty("--i", i));
  story.querySelectorAll(".summary-areas>li").forEach((area, i) => { area.style.setProperty("--g", i); index("li", area, "--t"); });
  index(".slide-stage>.slide-numbers>div");
  story.querySelectorAll(".seminar-cover-benefits").forEach(benefits => {
    const shapes = document.createElement("span");
    shapes.className = "cover-shapes";
    shapes.setAttribute("aria-hidden", "true");
    shapes.innerHTML = "<i></i><i></i><i></i>";
    benefits.prepend(shapes);
    index("dd", benefits);
  });
  // 큰 숫자(표지 혜택, 5장 숫자)도 같은 겹침 방식으로 굵어집니다.
  story.querySelectorAll(".seminar-cover-benefits dd, .slide-stage>.slide-numbers dd").forEach(value => {
    const wrap = document.createElement("span");
    wrap.className = "m-wt";
    wrap.append(weightLayers(value.textContent));
    value.replaceChildren(wrap);
  });
}

window.MonthlyMotion = {
  mount(root) {
    const scenes = [...root.querySelectorAll("[data-scene]")];
    const story = root.querySelector(".monthly-story");
    const slides = story?.classList.contains("seminar-deck");
    const rail = root.querySelector(".story-progress span");
    const header = document.querySelector(".menu-bar");
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer;
    let frame = 0;
    const setHeaderHeight = () => story?.style.setProperty("--header-h", `${header?.offsetHeight || 76}px`);
    const paintProgress = () => {
      frame = 0;
      if (!rail || media.matches) return;
      const bounds = root.getBoundingClientRect();
      const distance = Math.max(1, root.scrollHeight - window.innerHeight);
      rail.style.transform = `scaleY(${Math.min(1, Math.max(0, -bounds.top / distance))})`;
    };
    const onScroll = () => { if (!frame) frame = window.requestAnimationFrame(paintProgress); };
    const onResize = () => { setHeaderHeight(); onScroll(); };
    // 지금 장에 is-current를 다시 붙여 CSS 모션을 처음부터 재생합니다.
    const animated = slides && !media.matches && "IntersectionObserver" in window;
    let current;
    const enter = scene => {
      if (!animated || !scene || scene === current) return;
      current?.classList.remove("is-current");
      scene.classList.remove("is-current");
      scene.querySelectorAll(".slide-summary.is-replaying").forEach(summary => summary.classList.remove("is-replaying"));
      void scene.offsetWidth;
      scene.classList.add("is-current");
      current = scene;
    };
    const goTo = index => {
      const target = scenes[Math.max(0, Math.min(scenes.length - 1, index))];
      enter(target);
      if (slides) target?.focus({ preventScroll: true });
      target?.scrollIntoView({ behavior: slides ? "instant" : media.matches ? "auto" : "smooth", block: "start" });
    };
    const currentIndex = () => {
      const offset = (header?.offsetHeight || 0) + 8;
      let current = 0;
      scenes.forEach((scene, index) => { if (scene.getBoundingClientRect().top <= offset + 4) current = index; });
      return current;
    };
    const onKey = event => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (root.querySelector(".story-viewer[open]") || event.target.closest?.("input,select,textarea,dialog")) return;
      const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key] || (slides && { PageDown: 1, PageUp: -1 }[event.key]);
      if (!step) return;
      event.preventDefault();
      goTo(currentIndex() + step);
    };
    const onJump = event => {
      const arrow = event.target.closest?.("[data-slide-to]");
      if (slides && arrow && root.contains(arrow)) {
        goTo(Number(arrow.dataset.slideTo));
        return;
      }
      const button = event.target.closest?.("[data-jump]");
      if (!button || !root.contains(button)) return;
      const target = root.querySelector(`#scene-${Number(button.dataset.jump)}`);
      enter(target);
      if (slides) target?.focus({ preventScroll: true });
      target?.scrollIntoView({ behavior: slides ? "instant" : media.matches ? "auto" : "smooth", block: "start" });
    };
    setHeaderHeight();
    let slideObserver;
    // 개념 연결선은 모션 설정과 관계없이 그리고, 배치가 바뀌면(글꼴 로드·창 크기) 다시 그립니다.
    const summaries = [...root.querySelectorAll(".slide-summary")];
    const linkObserver = "ResizeObserver" in window ? new ResizeObserver(entries => entries.forEach(entry => drawSummaryLinks(entry.target))) : undefined;
    summaries.forEach(summary => { drawSummaryLinks(summary); linkObserver?.observe(summary); });
    // 카드를 누르면(또는 Enter·Space) 카드를 새로 만들어 끼워 '막연함 → 개념이 내려와 과제가 됨'을 처음부터 다시 재생합니다.
    const onReplay = event => {
      const card = event.target.closest?.(".summary-apply");
      if (!card || !root.contains(card)) return;
      if (event.type === "keydown") {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
      }
      const summary = card.closest(".slide-summary");
      const fresh = card.cloneNode(true);
      summary.classList.add("is-replaying");
      card.replaceWith(fresh);
      fresh.focus({ preventScroll: true });
    };
    root.addEventListener("click", onReplay);
    root.addEventListener("keydown", onReplay);
    document.fonts?.ready.then(() => summaries.forEach(drawSummaryLinks));
    if (animated) {
      prepareSlides(story);
      story.classList.add("motion-ready");
      slideObserver = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) enter(entry.target);
          else if (entry.target === current) { current.classList.remove("is-current"); current = undefined; }
        }
      }, { rootMargin: "-50% 0px -50% 0px", threshold: 0 }); // 화면 가운데 선을 지나는 장 하나
      scenes.forEach(scene => slideObserver.observe(scene));
    }
    if (!media.matches && "IntersectionObserver" in window) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add("is-in");
          observer.unobserve(entry.target);
        }
      }, { threshold: 0 });
      scenes.forEach(scene => { if (scene.getBoundingClientRect().top > window.innerHeight) observer.observe(scene); });
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onResize, { passive: true });
    document.addEventListener("keydown", onKey);
    root.addEventListener("click", onJump);
    paintProgress();
    return () => {
      observer?.disconnect();
      slideObserver?.disconnect();
      linkObserver?.disconnect();
      root.removeEventListener("click", onReplay);
      root.removeEventListener("keydown", onReplay);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onResize);
      document.removeEventListener("keydown", onKey);
      root.removeEventListener("click", onJump);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }
};
