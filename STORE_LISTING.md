# Chrome Web Store Listing

## Short Description (132 chars max)
```
Debug Apollo GraphQL apps: intercept queries, mock responses, modify variables, and update cache in real-time. Essential dev tool.
```

## Detailed Description
```
Apollo GraphQL Interceptor — a powerful developer tool for debugging and testing Apollo Client applications.

🔍 MONITOR
• View all GraphQL queries and mutations in real-time
• Inspect variables, responses, and query structure
• Filter by operation type and search by name
• Connection status indicator for Apollo Client

⚡ INTERCEPT & MOCK
• Mock any GraphQL response without backend changes
• Modify request variables on the fly
• Simulate GraphQL errors for error handling testing
• Mocks persist between page reloads

🔄 REAL-TIME UPDATES
• Apply Live: Update Apollo Cache instantly — UI updates without page reload
• Refetch: Re-execute queries with custom variables
• Execute mutations with modified variables

🛠️ DEVELOPER FEATURES
• Console API: window.__APOLLO_INTERCEPTOR__
• Export/import mock configurations
• Works with Apollo Client 2.x and 3.x
• Fallback support for any GraphQL client using fetch

PERFECT FOR:
• Testing error states and edge cases
• Developing UI without waiting for backend
• Debugging production issues locally
• QA testing with controlled data

⚠️ This is a DEVELOPER TOOL intended for testing and debugging purposes only.

100% LOCAL — All data stays in your browser. No tracking, no analytics, no external servers.
```

## Category
```
Developer Tools
```

## Language
```
English
```

## Tags/Keywords
```
graphql, apollo, apollo client, developer tools, debugging, mock, intercept, testing, api, react, vue
```

---

# Justification for Permissions (for Chrome Web Store review)

## `<all_urls>` host permission

**Justification:**
This extension is a developer tool designed to intercept and debug GraphQL operations on ANY website where Apollo Client or GraphQL is used. Developers need to test their applications across various environments (localhost, staging, production). Restricting to specific URLs would make the extension unusable for its intended purpose.

The extension:
1. Only activates when GraphQL operations are detected
2. Does not collect or transmit any user data
3. All processing happens locally in the browser
4. Is similar to other developer tools like React DevTools or Apollo Client DevTools that also require broad host permissions

## `storage` permission
Used to persist mock rules and settings locally between browser sessions.

## `activeTab` permission
Required to access the current tab for injecting the interceptor script and displaying operation data.

## `scripting` permission
Needed to inject the interceptor script (inject.js) into web pages to hook into Apollo Client.

## `tabs` permission
Used to track which tab operations belong to and clean up data when tabs are closed.

---

# Screenshots Requirements

1. **Screenshot 1:** Main popup showing list of intercepted operations
2. **Screenshot 2:** Editor panel with mock response being edited
3. **Screenshot 3:** Variables tab with refetch functionality
4. **Screenshot 4:** Operation with active mock indicator
5. **Screenshot 5:** Connection status (green dot) when Apollo is detected

Dimensions: 1280x800 or 640x400 pixels
Format: PNG or JPEG

