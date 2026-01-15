// Apollo GraphQL Interceptor - Content Script

(function() {
  'use strict';
  
  // Inject the interceptor script
  const script = document.createElement('script');
  script.src = chrome.runtime.getURL('inject.js');
  script.onload = function() { this.remove(); };
  (document.head || document.documentElement).appendChild(script);
  
  // Load saved mocks and send to inject script
  async function loadSavedMocks() {
    if (!isExtensionValid()) return;
    
    try {
      const result = await chrome.runtime.sendMessage({ type: 'GET_INTERCEPT_RULES' });
      const rules = result.rules || {};
      
      // Send each enabled mock to the page
      for (const rule of Object.values(rules)) {
        if (rule.enabled) {
          // Response mock
          if (rule.modifyResponse) {
            window.postMessage({
              source: 'apollo-interceptor-content',
              type: 'SET_MOCK',
              operationName: rule.operationName,
              data: rule.modifyResponse,
              enabled: true
            }, '*');
          }
          // Variables mock
          if (rule.modifyVariables) {
            window.postMessage({
              source: 'apollo-interceptor-content',
              type: 'SET_MOCK_VARIABLES',
              operationName: rule.operationName,
              variables: rule.modifyVariables,
              enabled: true
            }, '*');
          }
        }
      }
      
      console.log('[Apollo Interceptor] Loaded', Object.keys(rules).length, 'saved rules');
    } catch (e) {
      if (e.message?.includes('Extension context invalidated')) return;
      console.error('[Apollo Interceptor] Error loading mocks:', e);
    }
  }
  
  // Load mocks after inject script is ready
  setTimeout(loadSavedMocks, 100);
  
  // Check if extension context is valid
  function isExtensionValid() {
    try {
      return chrome.runtime && !!chrome.runtime.id;
    } catch {
      return false;
    }
  }
  
  // Listen for messages from injected script
  window.addEventListener('message', async (event) => {
    if (event.source !== window) return;
    const msg = event.data;
    if (!msg || msg.source !== 'apollo-interceptor-inject') return;
    
    // Skip if extension was reloaded
    if (!isExtensionValid()) return;
    
    try {
      if (msg.type === 'OPERATION_DETECTED') {
        await chrome.runtime.sendMessage({
          type: 'OPERATION_DETECTED',
          operation: msg.operation
        });
      }
      
      if (msg.type === 'APOLLO_CONNECTED') {
        await chrome.runtime.sendMessage({ type: 'APOLLO_CONNECTED' });
        // Re-send mocks when Apollo connects
        setTimeout(loadSavedMocks, 100);
      }
      
      if (msg.type === 'REQUEST_MOCKS') {
        loadSavedMocks();
      }
    } catch (e) {
      // Ignore "Extension context invalidated" errors (extension was reloaded)
      if (e.message?.includes('Extension context invalidated')) return;
      console.error('[Apollo Interceptor] Error:', e);
    }
  });
  
  // Listen for messages from popup/background
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    // Forward to page
    window.postMessage({
      source: 'apollo-interceptor-content',
      ...message
    }, '*');
    sendResponse({ ok: true });
    return true;
  });
  
  console.log('[Apollo Interceptor] Content script ready');
})();
