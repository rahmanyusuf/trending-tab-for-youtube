# Trending Tab for YouTube

A Chrome extension that brings a **Trending** button back to YouTube, with ranked video lists by topic for the UK and US.

YouTube removed its Trending page in 2025. This puts a Trending button back under **Home** in the sidebar.

## Features

- **11 tabs:** All, News, Education, Health, Tech & AI, Business, Finance, Sports, Fitness, Food and Travel, plus a UK/US switch
- **Ranked lists** of up to 50 videos
- **No Shorts**
- **Feels native:** follows YouTube's light and dark themes and works with the sidebar open or closed
- **Private:** no developer server, analytics or ads

**All** is YouTube's own chart. The other tabs rank recent videos by view count.

## Getting started

You need your own **YouTube Data API key**. It's free and takes a few minutes.

### 1. Install

1. Click **Code → Download ZIP** above and unzip it.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder.

### 2. Get an API key

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate).
2. [Enable the YouTube Data API v3](https://console.cloud.google.com/apis/library/youtube.googleapis.com).
3. [Create an API key](https://console.cloud.google.com/apis/credentials) and restrict it to **YouTube Data API v3**.

### 3. Connect it

The settings page opens when you install. Paste your key, accept the terms and click **Save**, then refresh YouTube and click **Trending**. Press **Esc** to close it.

## How it works

| File | Role |
|---|---|
| `manifest.json` | Manifest V3 configuration |
| `content.js` | Sidebar button and video panel, isolated in a Shadow DOM |
| `background.js` | YouTube Data API requests, filtering and caching |
| `options.html`, `options.js` | API key setup |

Plain JavaScript with no dependencies and no build step.

- **Charts and search:** All uses the API's `mostPopular` chart. Topic tabs use search, sorted by views.
- **Quality filters:** Shorts are detected and removed. Topic tabs keep English videos from English-speaking countries.
- **Quota care:** results are cached (15 minutes for All, 6 hours for topics), and the last saved list is shown if a request fails.

## Limitations

- A free API key allows about 100 searches a day, and one topic tab can use up to 4.
- Topic tabs can show fewer than 50 videos.
- Topic rankings are not official YouTube trending charts.

## Privacy

Your API key stays in your browser and is sent only to Google. See the [privacy policy](PRIVACY.md).

---

Not affiliated with or endorsed by YouTube or Google.
