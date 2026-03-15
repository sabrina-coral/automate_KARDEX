chrome.action.onClicked.addListener((tab) => {
  chrome.sidePanel.open({ windowId: tab.windowId });
});

// Relay messages from injected scripts back to sidepanel
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.type === "KARDEX_PROGRESS" || msg.type === "KARDEX_DONE" || msg.type === "KARDEX_ERROR") {
    // Forward to all extension views (sidepanel)
    chrome.runtime.sendMessage(msg).catch(() => {});
  }
});
