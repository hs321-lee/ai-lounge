"use strict";
window.MonthlyMedia = {
  mount(root, sections) {
    const viewer = root.querySelector(".story-viewer");
    if (!viewer || typeof viewer.showModal !== "function") return () => {};
    const image = viewer.querySelector(".story-viewer-image");
    const title = viewer.querySelector("#screen-viewer-title");
    const closeButton = viewer.querySelector("[data-viewer-close]");
    const previous = viewer.querySelector("[data-viewer-prev]");
    const next = viewer.querySelector("[data-viewer-next]");
    const source = viewer.querySelector("[data-viewer-source]");
    let trigger;
    let activeMedia;
    let activeIndex;
    const close = () => { if (viewer.open) viewer.close(); };
    const restoreFocus = () => { if (trigger?.isConnected) trigger.focus(); };
    const showMedia = index => {
      const media = activeMedia?.[index];
      if (!media) return;
      activeIndex = index;
      image.width = media.width;
      image.height = media.height;
      image.src = media.src;
      image.alt = media.alt;
      title.textContent = media.caption || "화면 크게 보기";
      if (source) {
        source.textContent = `${index + 1} / ${activeMedia.length} · ${media.source}`;
        previous.disabled = index === 0;
        next.disabled = index === activeMedia.length - 1;
      }
    };
    const onOpen = event => {
      const link = event.target.closest?.("[data-media]");
      if (!link || !root.contains(link)) return;
      const [sectionIndex, mediaIndex] = link.dataset.media.split("-").map(Number);
      const media = sections[sectionIndex]?.media;
      if (!media?.[mediaIndex]) return;
      event.preventDefault();
      trigger = link;
      activeMedia = media;
      showMedia(mediaIndex);
      viewer.showModal();
    };
    const goPrevious = () => showMedia(activeIndex - 1);
    const goNext = () => showMedia(activeIndex + 1);
    const onKey = event => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      showMedia(activeIndex + (event.key === "ArrowLeft" ? -1 : 1));
    };
    const onBackdrop = event => { if (event.target === viewer || event.target === image) close(); };
    root.addEventListener("click", onOpen);
    viewer.addEventListener("click", onBackdrop);
    viewer.addEventListener("close", restoreFocus);
    closeButton.addEventListener("click", close);
    previous?.addEventListener("click", goPrevious);
    next?.addEventListener("click", goNext);
    if (source) viewer.addEventListener("keydown", onKey);
    return () => {
      root.removeEventListener("click", onOpen);
      viewer.removeEventListener("click", onBackdrop);
      viewer.removeEventListener("close", restoreFocus);
      closeButton.removeEventListener("click", close);
      previous?.removeEventListener("click", goPrevious);
      next?.removeEventListener("click", goNext);
      viewer.removeEventListener("keydown", onKey);
      trigger = undefined;
      close();
    };
  }
};
