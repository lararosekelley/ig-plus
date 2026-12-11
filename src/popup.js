// strings.js loads first and holds all the text people see.
const TEXT = window.IG_PLUS_STRINGS.popup;
const DEFAULTS = { hideFeed: true, hideReels: true };

for (const element of document.querySelectorAll("[data-text]")) {
  element.textContent = TEXT[element.dataset.text];
}
const message = document.getElementById("message");
const phone = document.getElementById("phone");

document.getElementById("version").textContent =
  `v${chrome.runtime.getManifest().version}`;

chrome.storage.sync.get(DEFAULTS).then((settings) => {
  for (const input of document.querySelectorAll("input[type=checkbox]")) {
    input.checked = settings[input.name];
    input.onchange = () =>
      chrome.storage.sync.set({ [input.name]: input.checked });
  }
});

// Firefox for Android has no windows, and Instagram is already a phone there.
phone.hidden = !chrome.windows;
phone.onclick = async () => {
  const { error } = await chrome.runtime.sendMessage({
    type: "openPhoneWindow",
  });
  if (error) {
    message.textContent = TEXT.phoneWindowFailed.replace("{reason}", error);
    message.hidden = false;
  } else {
    window.close();
  }
};
