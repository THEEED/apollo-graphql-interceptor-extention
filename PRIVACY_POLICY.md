# Privacy Policy for Apollo GraphQL Interceptor

**Last updated:** January 15, 2026

## Overview

Apollo GraphQL Interceptor is a browser extension designed for developers to debug and test Apollo GraphQL applications. This privacy policy explains how the extension handles data.

## Data Collection

### What We DO NOT Collect
- We do **not** collect any personal information
- We do **not** track your browsing history
- We do **not** send any data to external servers
- We do **not** use analytics or tracking tools
- We do **not** store any data outside your browser

### What We Store Locally
The extension stores the following data **only in your browser's local storage** (`chrome.storage.local`):

1. **Mock Rules** — Custom rules you create to intercept GraphQL operations
2. **Bookmarks** — Saved configurations for quick reuse
3. **Extension State** — Whether the extension is enabled/disabled

This data:
- Never leaves your browser
- Is not synced to any cloud service
- Is deleted when you uninstall the extension
- Can be cleared manually at any time

## Data Processing

### GraphQL Operations
The extension intercepts GraphQL queries and mutations **only on the pages you visit** to:
- Display operation names, variables, and responses in the popup
- Allow you to mock responses for testing purposes

This data is:
- Processed entirely within your browser
- Stored temporarily in memory (cleared when you close the tab)
- Never transmitted to any external server

## Permissions Explained

| Permission | Purpose |
|------------|---------|
| `storage` | Save your mock rules and settings locally |
| `activeTab` | Access the current tab to intercept GraphQL operations |
| `scripting` | Inject the interceptor script into web pages |
| `tabs` | Identify tabs for operation tracking |
| `<all_urls>` | Work on any website that uses GraphQL (developer tool requirement) |

## Third-Party Services

This extension does **not** use any third-party services, APIs, or analytics.

## Open Source

This extension is open source. You can review the complete source code to verify our privacy practices.

## Children's Privacy

This extension is a developer tool and is not directed at children under 13.

## Changes to This Policy

We may update this privacy policy from time to time. Any changes will be reflected in the "Last updated" date above.

## Contact

If you have questions about this privacy policy, please open an issue in the project repository.

---

**Summary:** This extension is a local developer tool. All data stays in your browser. We collect nothing.

