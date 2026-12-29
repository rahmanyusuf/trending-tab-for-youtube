const API_URL = "https://www.googleapis.com/youtube/v3/videos";
const SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
const CACHE_MS = 15 * 60 * 1000;
const SEARCH_CACHE_MS = 6 * 60 * 60 * 1000; // searches have a much tighter daily quota
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// YouTube has no trending chart for these, so they are searches ranked by views.
const SEARCHES = {
  news: { videoCategoryId: "25" },
  education: { videoCategoryId: "27" },
  podcasts: { q: "podcast", videoDuration: "long" },
  health: { q: "health" },
  ai: { q: "AI|\"artificial intelligence\"" },
  tech: { videoCategoryId: "28" },
  business: { q: "business|startup" },
  finance: { q: "investing|\"personal finance\"" },
  science: { q: "science" },
  sports: { videoCategoryId: "17" },
  fitness: { q: "workout|fitness" },
  food: { q: "cooking|recipe" },
  travel: { videoCategoryId: "19" },
  comedy: { videoCategoryId: "23" },
};

// The key goes in a header so it never appears in a URL.
async function callApi(url, params, apiKey) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
    headers: { "X-Goog-Api-Key": apiKey },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Request failed (${response.status})`);
  return data.items || [];
}

async function getTrending({ region, category, force }) {
  const { apiKey, agreed } = await chrome.storage.local.get(["apiKey", "agreed"]);
  if (!apiKey || !agreed) return { error: "no-key" };

  const search = SEARCHES[category];
  const store = search ? chrome.storage.local : chrome.storage.session;
  const cacheKey = `chart:${region}:${category}`;
  const cached = (await store.get(cacheKey))[cacheKey];
  if (!force && cached && Date.now() - cached.at < (search ? SEARCH_CACHE_MS : CACHE_MS)) {
    return { videos: cached.videos };
  }

  const params = { part: "snippet,statistics,contentDetails" };
  if (search) {
    const found = await callApi(SEARCH_URL, {
      part: "id",
      type: "video",
      order: "viewCount",
      publishedAfter: new Date(Date.now() - WEEK_MS).toISOString(),
      regionCode: region,
      relevanceLanguage: "en",
      maxResults: "50",
      ...search,
    }, apiKey);
    if (!found.length) return { videos: [] };
    params.id = found.map((item) => item.id.videoId).join(",");
  } else {
    Object.assign(params, { chart: "mostPopular", regionCode: region, maxResults: "50" });
    if (category !== "0") params.videoCategoryId = category;
  }
  const items = await callApi(API_URL, params, apiKey);

  const videos = items.map((item) => ({
    id: item.id,
    title: item.snippet.title,
    channel: item.snippet.channelTitle,
    published: item.snippet.publishedAt,
    thumbnail: item.snippet.thumbnails.medium?.url,
    views: item.statistics?.viewCount,
    duration: item.contentDetails?.duration,
  }));
  if (search) videos.sort((a, b) => Number(b.views || 0) - Number(a.views || 0));
  await store.set({ [cacheKey]: { at: Date.now(), videos } });
  return { videos };
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "getTrending") {
    getTrending(message).then(sendResponse, (err) => sendResponse({ error: err.message }));
    return true; // keeps the channel open for the async reply
  }
  if (message.type === "openOptions") chrome.runtime.openOptionsPage();
});

// Show the setup steps straight after installing.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.runtime.openOptionsPage();
});

// Toolbar icon: toggle the panel on YouTube, or open YouTube with it showing.
chrome.action.onClicked.addListener(async (tab) => {
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "toggle" });
  } catch {
    chrome.tabs.create({ url: "https://www.youtube.com/#trending" });
  }
});
