// Menempel: klik ikon membuka popup. Dilepas: klik ikon membuka/mengecilkan panel melayang di halaman.
const setPopup = (place) => chrome.action.setPopup({ popup: place?.detached ? '' : 'popup.html' });
const syncPopup = async () => setPopup((await chrome.storage.local.get('place')).place);

syncPopup();
chrome.runtime.onInstalled.addListener(syncPopup);
chrome.runtime.onStartup.addListener(syncPopup);
chrome.storage.onChanged.addListener((changes) => {
  if (changes.place) setPopup(changes.place.newValue);
});

chrome.action.setBadgeBackgroundColor({ color: '#ff6740' });
chrome.action.setBadgeTextColor({ color: '#191a1c' });

chrome.action.onClicked.addListener((tab) => {
  chrome.tabs.sendMessage(tab.id, 'mdf:toggle').catch(() => {
    chrome.tabs.create({ url: 'https://mangadex.org/titles' });
  });
});

chrome.runtime.onMessage.addListener((message, sender) => {
  if (message.type === 'badge') chrome.action.setBadgeText({ tabId: sender.tab.id, text: message.text }).catch(() => {});
  // openPopup baru ada di Chrome 127. Di versi lama, popup tinggal dibuka lewat ikonnya.
  if (message.type === 'open-popup') syncPopup().then(() => chrome.action.openPopup?.()).catch(() => {});
});
