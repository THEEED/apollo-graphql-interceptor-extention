// Apollo GraphQL Interceptor - Background Service Worker

// Store for intercepted operations
const operationsStore = new Map();
const interceptRules = new Map();
const bookmarks = new Map();

// Default bookmarks/presets
const defaultBookmarks = {
  'mock-user': {
    id: 'mock-user',
    name: 'Mock User Response',
    type: 'response',
    operationType: 'query',
    operationName: 'GetUser',
    data: {
      user: {
        id: '999',
        name: 'Mock User',
        email: 'mock@example.com',
        __typename: 'User'
      }
    }
  },
  'mock-users-list': {
    id: 'mock-users-list',
    name: 'Mock Users List',
    type: 'response',
    operationType: 'query',
    operationName: 'GetAllUsers',
    data: {
      users: [
        { id: '1', name: 'Alice', email: 'alice@test.com', __typename: 'User' },
        { id: '2', name: 'Bob', email: 'bob@test.com', __typename: 'User' },
        { id: '3', name: 'Charlie', email: 'charlie@test.com', __typename: 'User' }
      ]
    }
  },
  'mock-error': {
    id: 'mock-error',
    name: 'Mock GraphQL Error',
    type: 'response',
    operationType: 'any',
    operationName: '*',
    errors: [
      {
        message: 'Mocked error from Apollo Interceptor',
        extensions: { code: 'MOCK_ERROR' }
      }
    ]
  },
  'delay-response': {
    id: 'delay-response',
    name: 'Delay Response (3s)',
    type: 'modifier',
    operationType: 'any',
    operationName: '*',
    delay: 3000
  },
  'modify-variables': {
    id: 'modify-variables',
    name: 'Add Debug Flag to Variables',
    type: 'request',
    operationType: 'any',
    operationName: '*',
    variableModifier: {
      __debug: true
    }
  }
};

// Initialize storage with defaults
chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get(['bookmarks', 'interceptRules', 'enabled']);
  
  if (!stored.bookmarks) {
    await chrome.storage.local.set({ bookmarks: defaultBookmarks });
  }
  
  if (stored.enabled === undefined) {
    await chrome.storage.local.set({ enabled: true });
  }
  
  if (!stored.interceptRules) {
    await chrome.storage.local.set({ interceptRules: {} });
  }
  
  console.log('[Apollo Interceptor] Extension installed and initialized');
});

// Message handling from content scripts and popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse);
  return true; // Keep channel open for async response
});

async function handleMessage(message, sender) {
  const tabId = sender.tab?.id || message.tabId;
  
  switch (message.type) {
    case 'APOLLO_CONNECTED':
      // Forward to popup
      chrome.runtime.sendMessage({
        type: 'OPERATION_UPDATED',
        tabId,
        operation: {
          operationName: '__APOLLO_CLIENT_CONNECTED__',
          operationType: 'info',
          source: 'apollo-client',
          timestamp: Date.now()
        }
      }).catch(() => {});
      return { success: true };
    
    case 'OPERATION_DETECTED':
      return handleOperationDetected(message, tabId);
    
    case 'GET_OPERATIONS':
      return getOperations(message.tabId || tabId);
    
    case 'GET_INTERCEPT_RULES':
      return getInterceptRules();
    
    case 'SET_INTERCEPT_RULE':
      return setInterceptRule(message.rule);
    
    case 'DELETE_INTERCEPT_RULE':
      return deleteInterceptRule(message.ruleId);
    
    case 'GET_BOOKMARKS':
      return getBookmarks();
    
    case 'ADD_BOOKMARK':
      return addBookmark(message.bookmark);
    
    case 'UPDATE_BOOKMARK':
      return updateBookmark(message.bookmark);
    
    case 'DELETE_BOOKMARK':
      return deleteBookmark(message.bookmarkId);
    
    case 'APPLY_BOOKMARK':
      return applyBookmark(message.bookmarkId, message.operationName);
    
    case 'GET_ENABLED':
      return getEnabled();
    
    case 'SET_ENABLED':
      return setEnabled(message.enabled);
    
    case 'CLEAR_OPERATIONS':
      return clearOperations(tabId);
    
    case 'INTERCEPT_CHECK':
      return checkIntercept(message.operation);
    
    default:
      return { error: 'Unknown message type' };
  }
}

// Operation handling
function handleOperationDetected(message, tabId) {
  if (!tabId) return { success: false, error: 'No tab ID' };
  
  const key = `${tabId}`;
  if (!operationsStore.has(key)) {
    operationsStore.set(key, []);
  }
  
  const operations = operationsStore.get(key);
  const operation = {
    ...message.operation,
    timestamp: Date.now(),
    id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`
  };
  
  operations.push(operation);
  
  // Keep only last 100 operations per tab
  if (operations.length > 100) {
    operations.shift();
  }
  
  // Notify popup if open
  chrome.runtime.sendMessage({
    type: 'OPERATION_UPDATED',
    tabId,
    operation
  }).catch(() => {}); // Ignore if popup not open
  
  return { success: true, operationId: operation.id };
}

function getOperations(tabId) {
  const key = `${tabId}`;
  return { operations: operationsStore.get(key) || [] };
}

function clearOperations(tabId) {
  const key = `${tabId}`;
  operationsStore.delete(key);
  return { success: true };
}

// Intercept rules
async function getInterceptRules() {
  const { interceptRules } = await chrome.storage.local.get('interceptRules');
  return { rules: interceptRules || {} };
}

async function setInterceptRule(rule) {
  const { interceptRules } = await chrome.storage.local.get('interceptRules');
  const rules = interceptRules || {};
  rules[rule.id] = rule;
  await chrome.storage.local.set({ interceptRules: rules });
  
  // Notify all tabs about rule change
  notifyAllTabs({ type: 'RULES_UPDATED', rules });
  
  return { success: true };
}

async function deleteInterceptRule(ruleId) {
  const { interceptRules } = await chrome.storage.local.get('interceptRules');
  const rules = interceptRules || {};
  delete rules[ruleId];
  await chrome.storage.local.set({ interceptRules: rules });
  
  notifyAllTabs({ type: 'RULES_UPDATED', rules });
  
  return { success: true };
}

async function checkIntercept(operation) {
  const { interceptRules, enabled } = await chrome.storage.local.get(['interceptRules', 'enabled']);
  
  if (!enabled) {
    return { intercept: false };
  }
  
  const rules = interceptRules || {};
  
  for (const rule of Object.values(rules)) {
    if (!rule.enabled) continue;
    
    const matchesName = rule.operationName === '*' || 
                        rule.operationName === operation.operationName;
    const matchesType = rule.operationType === 'any' || 
                        rule.operationType === operation.operationType;
    
    if (matchesName && matchesType) {
      return {
        intercept: true,
        rule
      };
    }
  }
  
  return { intercept: false };
}

// Bookmarks
async function getBookmarks() {
  const { bookmarks } = await chrome.storage.local.get('bookmarks');
  return { bookmarks: bookmarks || defaultBookmarks };
}

async function addBookmark(bookmark) {
  const { bookmarks } = await chrome.storage.local.get('bookmarks');
  const allBookmarks = bookmarks || {};
  
  bookmark.id = bookmark.id || `bookmark-${Date.now()}`;
  allBookmarks[bookmark.id] = bookmark;
  
  await chrome.storage.local.set({ bookmarks: allBookmarks });
  return { success: true, bookmark };
}

async function updateBookmark(bookmark) {
  const { bookmarks } = await chrome.storage.local.get('bookmarks');
  const allBookmarks = bookmarks || {};
  
  if (!allBookmarks[bookmark.id]) {
    return { success: false, error: 'Bookmark not found' };
  }
  
  allBookmarks[bookmark.id] = { ...allBookmarks[bookmark.id], ...bookmark };
  await chrome.storage.local.set({ bookmarks: allBookmarks });
  
  return { success: true };
}

async function deleteBookmark(bookmarkId) {
  const { bookmarks } = await chrome.storage.local.get('bookmarks');
  const allBookmarks = bookmarks || {};
  
  delete allBookmarks[bookmarkId];
  await chrome.storage.local.set({ bookmarks: allBookmarks });
  
  return { success: true };
}

async function applyBookmark(bookmarkId, operationName) {
  const { bookmarks } = await chrome.storage.local.get('bookmarks');
  const bookmark = bookmarks?.[bookmarkId];
  
  if (!bookmark) {
    return { success: false, error: 'Bookmark not found' };
  }
  
  // Create intercept rule from bookmark
  const rule = {
    id: `rule-from-bookmark-${bookmarkId}-${operationName}`,
    enabled: true,
    operationName: operationName || bookmark.operationName,
    operationType: bookmark.operationType,
    bookmarkId: bookmarkId,
    modifyResponse: bookmark.type === 'response' ? bookmark.data : null,
    modifyErrors: bookmark.errors || null,
    modifyVariables: bookmark.type === 'request' ? bookmark.variableModifier : null,
    delay: bookmark.delay || 0
  };
  
  await setInterceptRule(rule);
  return { success: true, rule };
}

// Enabled state
async function getEnabled() {
  const { enabled } = await chrome.storage.local.get('enabled');
  return { enabled: enabled !== false };
}

async function setEnabled(enabled) {
  await chrome.storage.local.set({ enabled });
  notifyAllTabs({ type: 'ENABLED_CHANGED', enabled });
  return { success: true };
}

// Notify all tabs
async function notifyAllTabs(message) {
  const tabs = await chrome.tabs.query({});
  tabs.forEach(tab => {
    if (tab.id) {
      chrome.tabs.sendMessage(tab.id, message).catch(() => {});
    }
  });
}

// Clean up when tab closes
chrome.tabs.onRemoved.addListener((tabId) => {
  operationsStore.delete(`${tabId}`);
});

console.log('[Apollo Interceptor] Background service worker started');

