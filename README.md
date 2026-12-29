# Trending Tab for YouTube

Puts a **Trending** button back in YouTube's sidebar, with numbered video lists for music, gaming, movies, news, AI, sport and more.

**You need your own YouTube API key.** It's free and takes a few minutes.

## 1. Add the extension

1. Click the green **Code** button above, then **Download ZIP**, and unzip it.
2. In Chrome, go to `chrome://extensions`.
3. Turn on **Developer mode** (top right).
4. Click **Load unpacked** and pick the unzipped folder. Keep that folder; Chrome runs the extension from it.

## 2. Get your free key

1. [Create a Google Cloud project](https://console.cloud.google.com/projectcreate). Any name is fine.
2. [Open the YouTube Data API](https://console.cloud.google.com/apis/library/youtube.googleapis.com) and click **Enable**.
3. [Open Credentials](https://console.cloud.google.com/apis/credentials), then **Create credentials → API key**.
4. Under **API restrictions** choose **YouTube Data API v3**, create the key and copy it.

## 3. Paste it in

1. Click **Details** on the extension, then **Extension options**.
2. Paste your key, tick the box and click **Save**.
3. Refresh YouTube and click **Trending**.

## Good to know

- All, Music, Gaming and Movies are YouTube's own charts.
- The other tabs show the most viewed uploads from the past 7 days. They are not official trending charts.
- A free key allows about 100 topic searches a day. Results are saved for 6 hours.
- Don't share your key.

[Privacy policy](PRIVACY.md). Not affiliated with or endorsed by YouTube or Google.
