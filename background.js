const API_URL = "https://www.googleapis.com/youtube/v3/videos";
const SEARCH_URL = "https://www.googleapis.com/youtube/v3/search";
const CACHE_MS = 15 * 60 * 1000;
const SEARCH_CACHE_MS = 6 * 60 * 60 * 1000; // searches have a much tighter daily quota
const DAY_MS = 24 * 60 * 60 * 1000;
const WANTED = 50; // videos per tab
const MAX_SEARCHES = 4; // per tab, to protect the daily allowance
const CHANNELS_URL = "https://www.googleapis.com/youtube/v3/channels";

// YouTube has no trending chart for these, so they are searches ranked by views.
const SEARCHES = {
  news: { videoCategoryId: "25" },
  education: { q: "education|explained|lesson|documentary" },
  health: { q: "health" },
  tech: { q: "technology|AI|\"artificial intelligence\"" },
  business: { q: "business|startup" },
  finance: { q: "investing|\"personal finance\"" },
  sports: { videoCategoryId: "17" },
  fitness: { q: "workout|fitness" },
  food: { q: "cooking|recipe" },
  travel: { videoCategoryId: "19" },
};

// The key goes in a header so it never appears in a URL.
async function request(url, params, apiKey) {
  const response = await fetch(`${url}?${new URLSearchParams(params)}`, {
    headers: { "X-Goog-Api-Key": apiKey },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error?.message || `Request failed (${response.status})`);
  return data;
}

const callApi = async (url, params, apiKey) => (await request(url, params, apiKey)).items || [];

// A search's country setting only means "can be watched there", so without this the
// most viewed results come from anywhere. Keeps English videos from English-speaking countries.
const ENGLISH_COUNTRIES = new Set(["GB", "US", "IE", "CA", "AU", "NZ"]);
const OTHER_ALPHABET = /(?!\p{Script=Latin})\p{L}/u; // e.g. Hindi or Tamil letters

function isEnglish(video, country) {
  const language = video.snippet.defaultAudioLanguage || video.snippet.defaultLanguage;
  if (language && !/^(en|zxx)/i.test(language)) return false;
  if (OTHER_ALPHABET.test(video.snippet.title.normalize("NFKC"))) return false;
  return !country || ENGLISH_COUNTRIES.has(country);
}

async function detailsInEnglish(ids, part, apiKey) {
  const items = await callApi(API_URL, { part, id: ids.join(",") }, apiKey);
  const channelIds = [...new Set(items.map((item) => item.snippet.channelId))];
  const channels = await callApi(CHANNELS_URL, { part: "snippet", id: channelIds.join(","), maxResults: "50" }, apiKey);
  const countries = new Map(channels.map((channel) => [channel.id, channel.snippet.country]));
  return items.filter((item) => isEnglish(item, countries.get(item.snippet.channelId)));
}

// Searches for videos too long to be Shorts, one search at a time: the past week first,
// then further back, until the tab is full or the search limit for a tab is reached.
async function searchVideos(search, region, part, apiKey) {
  const found = new Map();
  const seen = new Set();
  let searches = 0;
  const lengths = search.videoDuration ? [search.videoDuration] : ["medium", "long"]; // 4 minutes and up
  for (const days of [7, 30, 365]) {
    for (const videoDuration of lengths) {
      if (found.size >= WANTED || searches >= MAX_SEARCHES) return [...found.values()];
      searches++;
      try {
        const results = await callApi(SEARCH_URL, {
          part: "id",
          type: "video",
          order: "viewCount",
          publishedAfter: new Date(Date.now() - days * DAY_MS).toISOString(),
          regionCode: region,
          relevanceLanguage: "en",
          maxResults: "50",
          ...search,
          videoDuration,
        }, apiKey);
        const ids = results.map((item) => item.id.videoId).filter((id) => !seen.has(id));
        ids.forEach((id) => seen.add(id));
        if (!ids.length) continue;
        for (const item of await detailsInEnglish(ids, part, apiKey)) found.set(item.id, item);
      } catch (err) {
        if (found.size) return [...found.values()]; // keep what was already found
        throw err;
      }
    }
  }
  return [...found.values()];
}

async function getTrending({ region, category }) {
  const { apiKey, agreed } = await chrome.storage.local.get(["apiKey", "agreed"]);
  if (!apiKey || !agreed) return { error: "no-key" };

  const search = SEARCHES[category];
  const store = search ? chrome.storage.local : chrome.storage.session;
  const cacheKey = `english:${region}:${category}`;
  const cached = (await store.get(cacheKey))[cacheKey];
  if (cached && Date.now() - cached.at < (search ? SEARCH_CACHE_MS : CACHE_MS)) {
    return { videos: cached.videos };
  }

  const part = "snippet,statistics,contentDetails";
  let items = [];
  try {
    if (search) {
      items = await searchVideos(search, region, part, apiKey);
    } else {
      const params = { part, chart: "mostPopular", regionCode: region, maxResults: "50" };
      if (category !== "0") params.videoCategoryId = category;
      // Two pages, so that 50 are still left once Shorts are removed.
      let pageToken;
      for (let page = 0; page < 2; page++) {
        const data = await request(API_URL, pageToken ? { ...params, pageToken } : params, apiKey);
        items.push(...(data.items || []));
        pageToken = data.nextPageToken;
        if (!pageToken) break;
      }
    }
  } catch (err) {
    if (cached) return { videos: cached.videos };
    throw err;
  }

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
