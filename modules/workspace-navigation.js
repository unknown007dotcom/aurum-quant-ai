const nav = document.querySelector(".rail-nav");
const links = [...(nav?.querySelectorAll('a[href^="#"]') || [])];
const entries = links.map((link) => ({
  link,
  target: document.getElementById(decodeURIComponent(link.hash.slice(1))),
})).filter((entry) => entry.target);

if (nav && entries.length) {
  let frame = 0;

  function setActive(entry) {
    for (const item of entries) {
      const active = item.link === entry.link;
      item.link.classList.toggle("active", active);
      if (active) item.link.setAttribute("aria-current", "location");
      else item.link.removeAttribute("aria-current");
    }
  }

  function updateFromScroll() {
    frame = 0;
    if (!entries.length) return;

    const mobile = window.matchMedia("(max-width: 760px)").matches;
    const threshold = window.scrollY + (mobile ? nav.getBoundingClientRect().height : 0) + window.innerHeight * 0.46;
    const positions = entries.map((entry) => ({
      ...entry,
      top: entry.target.getBoundingClientRect().top + window.scrollY,
    }));
    const reached = positions.filter((entry) => entry.top <= threshold);
    if (!reached.length) {
      setActive(entries[0]);
      return;
    }

    // Keep the user-selected item while two navigation targets share a grid row.
    const lastReached = reached.at(-1);
    const current = entries.find((entry) => entry.link.classList.contains("active"));
    const currentPosition = current && positions.find((entry) => entry.link === current.link);
    const lastPosition = positions.find((entry) => entry.link === lastReached.link);
    const sameRow = currentPosition && lastPosition && Math.abs(currentPosition.top - lastPosition.top) < 48;
    setActive(sameRow ? current : lastReached);
  }

  function scheduleUpdate() {
    if (frame) return;
    frame = window.requestAnimationFrame(updateFromScroll);
  }

  nav.addEventListener("click", (event) => {
    const link = event.target.closest('a[href^="#"]');
    const entry = entries.find((item) => item.link === link);
    if (entry) setActive(entry);
  });
  window.addEventListener("scroll", scheduleUpdate, { passive: true });
  window.addEventListener("resize", scheduleUpdate, { passive: true });
  window.addEventListener("hashchange", scheduleUpdate);
  window.addEventListener("pageshow", scheduleUpdate);
  scheduleUpdate();
}

const layout = document.querySelector(".layout");
const consensus = document.getElementById("consensusPanel");
if (layout && consensus) {
  const syncConsensusLayout = () => {
    layout.classList.toggle("has-consensus", getComputedStyle(consensus).display !== "none");
  };
  new MutationObserver(syncConsensusLayout).observe(consensus, { attributes: true, attributeFilter: ["style", "class"] });
  syncConsensusLayout();
}
