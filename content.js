(() => {
  const TABS = [
    ["0", "All"],
    ["news", "News"],
    ["education", "Education"],
    ["health", "Health"],
    ["tech", "Tech & AI"],
    ["business", "Business"],
    ["finance", "Finance"],
    ["sports", "Sports"],
    ["fitness", "Fitness"],
    ["food", "Food"],
    ["travel", "Travel"],
  ];
  const SEARCH_TABS = TABS.slice(1).map(([id]) => id); // everything except YouTube's own chart
  const REGIONS = ["GB", "US"];

  const CSS = `
    :host { all: initial; }
    .panel { position: fixed; inset: 56px 0 0 0; z-index: 2019; overflow-y: auto;
      background: #fff; color: #0f0f0f; font: 14px/1.4 Roboto, Arial, sans-serif; }
    .panel[hidden] { display: none; }
    header { position: sticky; top: 0; display: flex; flex-wrap: wrap; gap: 8px;
      align-items: center; padding: 16px 24px; background: inherit; }
    h1 { font-size: 20px; margin: 0 16px 0 0; }
    button, select { font: inherit; color: inherit; background: #f2f2f2; border: 0;
      border-radius: 8px; padding: 6px 12px; cursor: pointer; }
    button[aria-pressed="true"] { background: #0f0f0f; color: #fff; }
    .status { padding: 0 24px; }
    footer { display: flex; gap: 16px; padding: 0 24px 24px; font-size: 12px; opacity: .7; }
    .grid { display: grid; gap: 32px 16px; padding: 8px 24px 40px;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); }
    a { color: inherit; text-decoration: none; }
    .thumb { position: relative; aspect-ratio: 16 / 9; border-radius: 12px; overflow: hidden; background: #ddd; }
    .thumb img { width: 100%; height: 100%; object-fit: cover; }
    .length { position: absolute; right: 6px; bottom: 6px; padding: 1px 5px; border-radius: 4px;
      background: rgba(0,0,0,.8); color: #fff; font-size: 12px; }
    .title { margin: 8px 0 4px; font-weight: 500; display: -webkit-box;
      -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .meta { color: #606060; font-size: 13px; }
    .rank { margin-top: 2px; font-size: 13px; font-weight: 700; }
    .panel.dark { background: #0f0f0f; color: #f1f1f1; }
    .dark button, .dark select { background: #272727; }
    .dark button[aria-pressed="true"] { background: #f1f1f1; color: #0f0f0f; }
    .dark .meta { color: #aaa; }
  `;

  let category = "0";
  let region = "GB";
  let panel, grid, status, tabButtons, regionSelect;
  let requestId = 0;

  function el(tag, props = {}, children = []) {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  }

  function build() {
    const host = el("div", { id: "yt-trending-tab" });
    const root = host.attachShadow({ mode: "open" });

    tabButtons = TABS.map(([id, label]) =>
      el("button", { textContent: label, onclick: () => {
        category = id;
        load();
      } })
    );
    const names = new Intl.DisplayNames(["en"], { type: "region" });
    regionSelect = el("select", { ariaLabel: "Country" },
      REGIONS.map((code) => el("option", { value: code, textContent: names.of(code) })));
    regionSelect.onchange = () => {
      if (!reconnected()) return;
      region = regionSelect.value;
      chrome.storage.local.set({ region });
      load();
    };

    status = el("p", { className: "status", role: "status" });
    grid = el("div", { className: "grid" });
    panel = el("div", { className: "panel", hidden: true }, [
      el("header", {}, [
        el("h1", { textContent: "Trending" }),
        ...tabButtons,
        regionSelect,
      ]),
      status,
      grid,
      el("footer", {}, [
        el("a", { href: "https://github.com/rahmanyusuf/trending-tab-for-youtube/blob/main/PRIVACY.md", target: "_blank", textContent: "Privacy policy" }),
        el("a", { href: "https://www.youtube.com/t/terms", target: "_blank", textContent: "YouTube Terms" }),
      ]),
    ]);
    root.append(el("style", { textContent: CSS }), panel);
    document.documentElement.append(host);
  }

  function formatViews(views) {
    if (views === undefined) return "";
    return new Intl.NumberFormat("en", { notation: "compact" }).format(Number(views)) + " views";
  }

  function formatAge(iso) {
    const seconds = (Date.now() - new Date(iso)) / 1000;
    const units = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
    const [unit, size] = units.find(([, s]) => seconds >= s) || units.at(-1);
    return new Intl.RelativeTimeFormat("en").format(-Math.floor(seconds / size), unit);
  }

  // Turns an ISO 8601 duration such as PT1H2M3S into seconds.
  function toSeconds(iso) {
    const match = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso || "");
    if (!match) return 0;
    const [d, h, m, s] = match.slice(1).map((n) => Number(n || 0));
    return d * 86400 + h * 3600 + m * 60 + s;
  }

  function formatDuration(iso) {
    const total = toSeconds(iso);
    if (!total) return "";
    const hours = Math.floor(total / 3600);
    const mins = Math.floor((total % 3600) / 60);
    const secs = String(total % 60).padStart(2, "0");
    return hours ? `${hours}:${String(mins).padStart(2, "0")}:${secs}` : `${mins}:${secs}`;
  }

  // The search-based tabs are not official charts, so they are not called trending.
  function rankLabel(rank) {
    const name = TABS.find(([id]) => id === category)[1];
    if (category === "0") return `#${rank} trending`;
    return `#${rank} ${SEARCH_TABS.includes(category) ? "most viewed" : "trending"} in ${name}`;
  }

  // The API doesn't say what is a Short. YouTube answers /shorts/ID with the page itself
  // for a Short, and redirects for a normal video. Shorts are at most 3 minutes long.
  const shortChecks = new Map();
  function isShort(video) {
    const seconds = toSeconds(video.duration);
    if (!seconds || seconds > 180) return false;
    if (!shortChecks.has(video.id)) {
      shortChecks.set(video.id, fetch(`/shorts/${encodeURIComponent(video.id)}`, { method: "HEAD", redirect: "manual" })
        .then((response) => response.ok, () => {
          shortChecks.delete(video.id); // try again next time
          return false;
        }));
    }
    return shortChecks.get(video.id);
  }

  function card(video, index) {
    const length = formatDuration(video.duration);
    const thumb = el("div", { className: "thumb" }, [
      el("img", { src: video.thumbnail || "", alt: "", loading: "lazy" }),
      ...(length ? [el("span", { className: "length", textContent: length })] : []),
    ]);
    return el("a", { href: `/watch?v=${encodeURIComponent(video.id)}`, onclick: close }, [
      thumb,
      el("div", { className: "title", textContent: video.title }),
      el("div", { className: "meta", textContent: video.channel }),
      el("div", { className: "meta", textContent: [formatViews(video.views), formatAge(video.published)].filter(Boolean).join(" • ") }),
      el("div", { className: "rank", textContent: rankLabel(index + 1) }),
    ]);
  }

  async function load() {
    const id = ++requestId;
    tabButtons.forEach((button, i) => button.setAttribute("aria-pressed", TABS[i][0] === category));
    grid.replaceChildren();
    status.textContent = "Loading…";

    let result;
    try {
      result = await chrome.runtime.sendMessage({ type: "getTrending", region, category });
    } catch {
      result = { error: "The extension was updated or reloaded. Refresh this page." };
    }
    if (id !== requestId) return; // a newer tab or country was picked

    if (result.error === "no-key") {
      status.replaceChildren(
        "Set up your free YouTube API key to see videos. ",
        el("button", { textContent: "Show me how", onclick: () => chrome.runtime.sendMessage({ type: "openOptions" }) })
      );
    } else if (/quota/i.test(result.error)) {
      status.textContent = "You've used today's free YouTube searches. They reset at midnight Pacific time (8am in the UK). The All tab may still work.";
    } else if (result.error) {
      status.textContent = `Couldn't load this chart: ${result.error}`;
    } else {
      const flags = await Promise.all(result.videos.map(isShort));
      if (id !== requestId) return;
      const videos = result.videos.filter((_, i) => !flags[i]);
      status.textContent = videos.length ? "" : "No videos found for this country.";
      grid.replaceChildren(...videos.slice(0, 50).map(card));
    }
  }

  // Start the panel where YouTube's sidebar ends, whether that is the full menu, the narrow one or neither.
  function fitBesideSidebar() {
    const sidebars = document.querySelectorAll("tp-yt-app-drawer#guide #contentContainer, ytd-mini-guide-renderer");
    const edges = [...sidebars].filter((node) => node.offsetWidth).map((node) => node.getBoundingClientRect().right);
    panel.style.left = `${Math.max(0, ...edges)}px`;
  }
  let fitTimer;

  // After the extension is reloaded or updated, the copy of this script already on the page
  // can no longer reach it. Refreshing the page loads the new copy.
  function reconnected() {
    if (chrome.runtime?.id) return true;
    location.hash = "trending"; // reopens the panel after the refresh
    location.reload();
    return false;
  }

  async function open() {
    if (!reconnected()) return;
    if (!panel) build();
    const saved = await chrome.storage.local.get("region");
    region = REGIONS.includes(saved.region) ? saved.region : "GB";
    regionSelect.value = region;
    panel.classList.toggle("dark", document.documentElement.hasAttribute("dark"));
    panel.hidden = false;
    fitBesideSidebar();
    clearInterval(fitTimer);
    fitTimer = setInterval(fitBesideSidebar, 100); // follows the menu as it slides open or shut
    load();
  }

  function close() {
    if (panel) panel.hidden = true;
    clearInterval(fitTimer);
    if (location.hash === "#trending") history.replaceState(history.state, "", location.pathname + location.search);
  }

  const toggle = () => (panel && !panel.hidden ? close() : open());

  // An outline flame in the same style as YouTube's sidebar icons.
  function flameIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    const path = document.createElementNS(ns, "path");
    const attrs = { viewBox: "0 0 24 24", width: "24", height: "24", fill: "none", stroke: "currentColor",
      "stroke-width": "1.8", "stroke-linejoin": "round", "aria-hidden": "true" };
    for (const [name, value] of Object.entries(attrs)) svg.setAttribute(name, value);
    path.setAttribute("d", "M12 3C13 7 18 9 18 14C18 18 15.3 21 12 21C8.7 21 6 18 6 14.5C6 12 7.2 10.2 8.8 9C8.8 11 9.6 12 10.8 12.3C10 8.5 10.8 5.5 12 3Z");
    svg.append(path);
    return svg;
  }

  // The same button for the narrow sidebar shown when the menu is closed: icon only.
  function addMiniButton() {
    if (document.getElementById("yt-trending-mini")) return;
    const home = document.querySelector('ytd-mini-guide-renderer a[href="/"]')?.closest("ytd-mini-guide-entry-renderer");
    if (!home) return;
    const button = el("button", { id: "yt-trending-mini", title: "Trending", ariaLabel: "Trending", onclick: toggle },
      [flameIcon()]);
    button.style.margin = getComputedStyle(home).margin; // line up with YouTube's buttons
    home.after(button);
  }

  // Adds the sidebar entry under Home. YouTube re-renders the sidebar, so this runs repeatedly.
  function addSidebarButton() {
    addMiniButton();
    if (document.getElementById("yt-trending-entry")) return;
    const home = document.querySelector('ytd-guide-renderer a[href="/"]:not(#logo)')?.closest("ytd-guide-entry-renderer");
    if (!home) return;
    home.after(el("button", { id: "yt-trending-entry", onclick: toggle }, [
      flameIcon(),
      el("span", { textContent: "Trending" }),
    ]));
  }

  // Colours follow YouTube's theme, which it marks with a "dark" attribute on <html>.
  document.head.append(el("style", { textContent: `
    #yt-trending-entry { display: flex; align-items: center; gap: 24px; width: 100%; height: 40px;
      padding: 0 12px; border: 0; border-radius: 10px; background: none; color: #0f0f0f;
      font: 14px Roboto, Arial, sans-serif; text-align: left; cursor: pointer; }
    #yt-trending-entry svg { flex: none; }
    #yt-trending-entry:hover { background: rgba(0,0,0,.05); }
    html[dark] #yt-trending-entry { color: #f1f1f1; }
    html[dark] #yt-trending-entry:hover { background: rgba(255,255,255,.1); }
    #yt-trending-mini { display: flex; flex: none; align-items: center; justify-content: center; width: 48px;
      height: 40px; padding: 0; border: 0; border-radius: 20px; background: none; color: #0f0f0f; cursor: pointer; }
    #yt-trending-mini:hover { background: rgba(0,0,0,.05); }
    html[dark] #yt-trending-mini { color: #f1f1f1; }
    html[dark] #yt-trending-mini:hover { background: rgba(255,255,255,.1); }
  ` }));

  let scheduled = false;
  new MutationObserver(() => {
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { scheduled = false; addSidebarButton(); }, 300);
  }).observe(document.body, { childList: true, subtree: true });
  addSidebarButton();

  document.addEventListener("yt-navigate-start", close);
  document.addEventListener("click", (e) => {
    if (e.target.closest?.("ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer, ytd-topbar-logo-renderer")) close();
  }, true);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  chrome.runtime.onMessage.addListener((message) => { if (message.type === "toggle") toggle(); });
  if (location.hash === "#trending") open();
})();
