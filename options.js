const input = document.getElementById("key");
const status = document.getElementById("status");

const agree = document.getElementById("agree");

chrome.storage.local.get(["apiKey", "agreed"]).then(({ apiKey, agreed }) => {
  input.value = apiKey || "";
  agree.checked = Boolean(agreed);
});

document.getElementById("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  await chrome.storage.local.set({ apiKey: input.value.trim(), agreed: agree.checked });
  status.textContent = "Saved. Now refresh YouTube and click Trending.";
});
