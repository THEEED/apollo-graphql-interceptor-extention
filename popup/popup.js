// Apollo GraphQL Interceptor - Popup Script

class ApolloInterceptorPopup {
  constructor() {
    this.currentTab = null;
    this.operations = new Map(); // operationName -> operation data
    this.mocks = new Map(); // operationName -> mock response data
    this.varMocks = new Map(); // operationName -> mock variables
    this.selectedOperation = null;
    this.apolloConnected = false;
    
    this.init();
  }

    async init() {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        this.currentTab = tab;

        await this.loadData();
        this.setupEventListeners();
        this.listenForUpdates();
    }

    async loadData() {
        // Load operations
        const opsResult = await chrome.runtime.sendMessage({
            type: 'GET_OPERATIONS',
            tabId: this.currentTab?.id
        });

        // Process operations - keep latest of each name
        for (const op of (opsResult.operations || [])) {
            if (op.operationType === 'info') {
                if (op.operationName === '__APOLLO_CLIENT_CONNECTED__' || op.source === 'apollo-client') {
                    this.apolloConnected = true;
                }
                continue;
            }

            const existing = this.operations.get(op.operationName);
            if (!existing || op.timestamp > existing.timestamp) {
                this.operations.set(op.operationName, op);
            }
        }

    // Load mocks (rules)
    const rulesResult = await chrome.runtime.sendMessage({ type: 'GET_INTERCEPT_RULES' });
    for (const rule of Object.values(rulesResult.rules || {})) {
      if (rule.enabled) {
        if (rule.modifyResponse) {
          this.mocks.set(rule.operationName, {
            ruleId: rule.id,
            data: rule.modifyResponse
          });
        }
        if (rule.modifyVariables) {
          this.varMocks.set(rule.operationName, {
            ruleId: rule.id,
            variables: rule.modifyVariables
          });
        }
      }
    }

        // Load enabled state
        const enabledResult = await chrome.runtime.sendMessage({ type: 'GET_ENABLED' });
        document.getElementById('enableToggle').checked = enabledResult.enabled;

        this.updateApolloStatus();
        this.renderOperations();
    }

    updateApolloStatus() {
        const dot = document.querySelector('.status-dot');
        if (this.apolloConnected) {
            dot.classList.add('connected');
            dot.title = 'Apollo Client connected';
        } else {
            dot.classList.remove('connected');
            dot.title = 'Apollo Client not detected';
        }
    }

    setupEventListeners() {
        // Enable toggle
        document.getElementById('enableToggle').addEventListener('change', (e) => {
            chrome.runtime.sendMessage({ type: 'SET_ENABLED', enabled: e.target.checked });
        });

        // Filters
        document.getElementById('typeFilter').addEventListener('change', () => this.renderOperations());
        document.getElementById('searchFilter').addEventListener('input', () => this.renderOperations());

        // Clear
        document.getElementById('clearBtn').addEventListener('click', async () => {
            await chrome.runtime.sendMessage({ type: 'CLEAR_OPERATIONS', tabId: this.currentTab?.id });
            this.operations.clear();
            this.apolloConnected = false;
            this.updateApolloStatus();
            this.closeEditor();
            this.renderOperations();
        });

        // Editor tabs
        document.querySelectorAll('.editor-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchEditorTab(tab.dataset.tab));
        });

        // Close editor
        document.getElementById('closeEditorBtn').addEventListener('click', () => this.closeEditor());

        // Copy data
        document.getElementById('copyDataBtn').addEventListener('click', () => {
            const data = document.getElementById('dataEditor').value;
            navigator.clipboard.writeText(data);
        });

    // Apply mock
    document.getElementById('applyMockBtn').addEventListener('click', () => this.applyMock());
    
    // Set error and apply immediately
    document.getElementById('setErrorBtn').addEventListener('click', () => this.setErrorAndApply());
    
    // Apply Live - update cache immediately
    document.getElementById('applyLiveBtn').addEventListener('click', () => this.applyLive());
    
    // Mock toggle
    document.getElementById('mockEnabled').addEventListener('change', (e) => {
      if (!e.target.checked && this.selectedOperation) {
        this.removeMock(this.selectedOperation.operationName);
      }
    });
    
    // Apply Variables
    document.getElementById('applyVarsBtn').addEventListener('click', () => this.applyVariables());
    
    // Variables mock toggle
    document.getElementById('mockVarsEnabled').addEventListener('change', (e) => {
      if (!e.target.checked && this.selectedOperation) {
        this.removeVarMock(this.selectedOperation.operationName);
      }
    });
    
    // Refetch with variables
    document.getElementById('refetchBtn').addEventListener('click', () => this.refetchWithVariables());
    
    // Refetch all queries (for mutations)
    document.getElementById('refetchAllBtn').addEventListener('click', () => this.executeMutationAndRefetch());
    
    // Check if variables changed - show/hide refetch button
    document.getElementById('variablesEditor').addEventListener('input', () => this.checkVariablesChanged());
  }

    listenForUpdates() {
        chrome.runtime.onMessage.addListener((message) => {
            if (message.type === 'OPERATION_UPDATED' && message.tabId === this.currentTab?.id) {
                const op = message.operation;

                if (op.operationType === 'info') {
                    if (op.source === 'apollo-client' || op.operationName?.includes('APOLLO')) {
                        this.apolloConnected = true;
                        this.updateApolloStatus();
                    }
                    return;
                }

                // Update operation
                const existing = this.operations.get(op.operationName);
                if (!existing || op.timestamp > existing.timestamp) {
                    this.operations.set(op.operationName, op);
                    this.renderOperations();

                    // Update editor if this operation is selected
                    if (this.selectedOperation?.operationName === op.operationName) {
                        this.updateEditor(op);
                    }
                }
            }
        });
    }

    switchEditorTab(tabName) {
        document.querySelectorAll('.editor-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tabName);
        });
        document.querySelectorAll('.tab-panel').forEach(p => {
            p.classList.toggle('active', p.id === `${tabName}-panel`);
        });
    }

  renderOperations() {
    const container = document.getElementById('operationsContainer');
    const typeFilter = document.getElementById('typeFilter').value;
    const searchFilter = document.getElementById('searchFilter').value.toLowerCase();
    
    // Filter operations
    let ops = Array.from(this.operations.values()).filter(op => {
      if (typeFilter !== 'all' && op.operationType !== typeFilter) return false;
      if (searchFilter && !op.operationName.toLowerCase().includes(searchFilter)) return false;
      return true;
    });
    
    // Sort by timestamp desc
    ops.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    
    if (ops.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">📡</span>
          <p>No operations yet</p>
          <small>Execute GraphQL queries on the page</small>
        </div>
      `;
      return;
    }
    
    container.innerHTML = ops.map(op => {
      const isMocked = this.mocks.has(op.operationName);
      const hasVarMock = this.varMocks.has(op.operationName);
      const isSelected = this.selectedOperation?.operationName === op.operationName;
      const time = op.timestamp ? new Date(op.timestamp).toLocaleTimeString() : '';
      const badge = op.operationType === 'mutation' ? 'M' : 'Q';
      
      let badges = '';
      if (isMocked) badges += '<span class="op-mock-badge">DATA</span>';
      if (hasVarMock) badges += '<span class="op-mock-badge vars">VARS</span>';
      
      return `
        <div class="operation-item ${isSelected ? 'selected' : ''} ${isMocked || hasVarMock ? 'mocked' : ''}" 
             data-name="${this.escape(op.operationName)}">
          <span class="op-badge ${op.operationType}">${badge}</span>
          <div class="op-info">
            <div class="op-name">${this.escape(op.operationName)}</div>
            <div class="op-meta">${time} ${op.source ? '· ' + op.source : ''}</div>
          </div>
          <div class="op-badges">${badges}</div>
        </div>
      `;
    }).join('');

        // Click handlers
        container.querySelectorAll('.operation-item').forEach(item => {
            item.addEventListener('click', () => {
                const op = this.operations.get(item.dataset.name);
                if (op) this.openEditor(op);
            });
        });
    }

    openEditor(op) {
        this.selectedOperation = op;

        // Update header
        document.getElementById('editorName').textContent = op.operationName;
        const badge = document.getElementById('editorBadge');
        badge.textContent = op.operationType === 'mutation' ? 'M' : 'Q';
        badge.className = `op-badge ${op.operationType}`;

        this.updateEditor(op);

        // Show editor
        document.getElementById('editorPanel').classList.add('open');
        this.switchEditorTab('data');
        this.renderOperations(); // Update selected state
    }

  updateEditor(op) {
    // Data tab
    const dataEditor = document.getElementById('dataEditor');
    const mockData = this.mocks.get(op.operationName);
    
    if (mockData) {
      dataEditor.value = JSON.stringify(mockData.data, null, 2);
      document.getElementById('mockEnabled').checked = true;
    } else if (op.data) {
      dataEditor.value = JSON.stringify(op.data, null, 2);
      document.getElementById('mockEnabled').checked = false;
    } else {
      dataEditor.value = '';
      document.getElementById('mockEnabled').checked = false;
    }
    
    // Variables tab
    const varMock = this.varMocks.get(op.operationName);
    if (varMock) {
      document.getElementById('variablesEditor').value = JSON.stringify(varMock.variables, null, 2);
      document.getElementById('mockVarsEnabled').checked = true;
    } else {
      document.getElementById('variablesEditor').value = JSON.stringify(op.variables || {}, null, 2);
      document.getElementById('mockVarsEnabled').checked = false;
    }
    
    // Query tab
    document.getElementById('queryViewer').textContent = op.query || 'No query available';
    
    // Hide refetch buttons initially
    document.getElementById('refetchBtn').classList.add('hidden');
    document.getElementById('refetchAllBtn').classList.add('hidden');
  }

    closeEditor() {
        document.getElementById('editorPanel').classList.remove('open');
        this.selectedOperation = null;
        this.renderOperations();
    }

  // Apply Live - update Apollo cache immediately (UI updates instantly)
  async applyLive() {
    if (!this.selectedOperation) return;
    
    const opName = this.selectedOperation.operationName;
    const dataText = document.getElementById('dataEditor').value;
    
    let data;
    try {
      data = JSON.parse(dataText);
    } catch (e) {
      alert('Invalid JSON');
      return;
    }
    
    // Send UPDATE_CACHE message to page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'UPDATE_CACHE',
      operationName: opName,
      data
    });
    
    // Update local data
    this.selectedOperation.data = data;
    this.operations.set(opName, this.selectedOperation);
    
    console.log('⚡ Live update sent for:', opName);
  }
  
  async applyMock() {
    if (!this.selectedOperation) return;
    
    const opName = this.selectedOperation.operationName;
    const dataText = document.getElementById('dataEditor').value;
    const enabled = document.getElementById('mockEnabled').checked;
    
    if (!enabled) {
      await this.removeMock(opName);
      return;
    }
    
    let data;
    try {
      data = JSON.parse(dataText);
    } catch (e) {
      alert('Invalid JSON');
      return;
    }
    
    // Create/update rule
    const ruleId = this.mocks.get(opName)?.ruleId || `mock-${opName}-${Date.now()}`;
    const rule = {
      id: ruleId,
      name: `Mock: ${opName}`,
      enabled: true,
      operationName: opName,
      operationType: this.selectedOperation.operationType || 'any',
      modifyResponse: data
    };
    
    await chrome.runtime.sendMessage({ type: 'SET_INTERCEPT_RULE', rule });
    this.mocks.set(opName, { ruleId, data });
    
    // Send to page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'SET_MOCK',
      operationName: opName,
      data,
      enabled: true
    });
    
    this.renderOperations();
    console.log('Mock applied for:', opName);
  }

  async removeMock(opName) {
    const mock = this.mocks.get(opName);
    if (mock?.ruleId) {
      await chrome.runtime.sendMessage({ type: 'DELETE_INTERCEPT_RULE', ruleId: mock.ruleId });
    }
    this.mocks.delete(opName);
    
    // Notify page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'SET_MOCK',
      operationName: opName,
      enabled: false
    });
    
    this.renderOperations();
    console.log('Mock removed for:', opName);
  }
  
  // Apply Variables Mock
  async applyVariables() {
    if (!this.selectedOperation) return;
    
    const opName = this.selectedOperation.operationName;
    const varsText = document.getElementById('variablesEditor').value;
    const enabled = document.getElementById('mockVarsEnabled').checked;
    
    if (!enabled) {
      await this.removeVarMock(opName);
      return;
    }
    
    let variables;
    try {
      variables = JSON.parse(varsText);
    } catch (e) {
      alert('Invalid JSON');
      return;
    }
    
    // Create/update rule
    const ruleId = this.varMocks.get(opName)?.ruleId || `varmock-${opName}-${Date.now()}`;
    const rule = {
      id: ruleId,
      name: `Vars: ${opName}`,
      enabled: true,
      operationName: opName,
      operationType: this.selectedOperation.operationType || 'any',
      modifyVariables: variables
    };
    
    await chrome.runtime.sendMessage({ type: 'SET_INTERCEPT_RULE', rule });
    this.varMocks.set(opName, { ruleId, variables });
    
    // Send to page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'SET_MOCK_VARIABLES',
      operationName: opName,
      variables,
      enabled: true
    });
    
    this.renderOperations();
    console.log('Variables mock applied for:', opName);
  }
  
  async removeVarMock(opName) {
    const mock = this.varMocks.get(opName);
    if (mock?.ruleId) {
      await chrome.runtime.sendMessage({ type: 'DELETE_INTERCEPT_RULE', ruleId: mock.ruleId });
    }
    this.varMocks.delete(opName);
    
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'SET_MOCK_VARIABLES',
      operationName: opName,
      enabled: false
    });
    
    this.renderOperations();
    console.log('Variables mock removed for:', opName);
  }

  // Check if variables in editor differ from original
  checkVariablesChanged() {
    if (!this.selectedOperation) return;
    
    const refetchBtn = document.getElementById('refetchBtn');
    const refetchAllBtn = document.getElementById('refetchAllBtn');
    const editorText = document.getElementById('variablesEditor').value;
    const isMutation = this.selectedOperation.operationType === 'mutation';
    
    try {
      const editorVars = JSON.parse(editorText);
      const originalVars = this.selectedOperation.variables || {};
      
      // Compare JSON strings
      const changed = JSON.stringify(editorVars) !== JSON.stringify(originalVars);
      
      if (changed) {
        if (isMutation) {
          // For mutations - show "Refetch Queries" button
          refetchBtn.classList.add('hidden');
          refetchAllBtn.classList.remove('hidden');
        } else {
          // For queries - show "Refetch" button
          refetchBtn.classList.remove('hidden');
          refetchAllBtn.classList.add('hidden');
        }
      } else {
        refetchBtn.classList.add('hidden');
        refetchAllBtn.classList.add('hidden');
      }
    } catch (e) {
      // Invalid JSON - hide buttons
      refetchBtn.classList.add('hidden');
      refetchAllBtn.classList.add('hidden');
    }
  }
  
  // Refetch query with current variables from editor
  async refetchWithVariables() {
    if (!this.selectedOperation) return;
    
    const opName = this.selectedOperation.operationName;
    const varsText = document.getElementById('variablesEditor').value;
    
    let variables;
    try {
      variables = JSON.parse(varsText);
    } catch (e) {
      alert('Invalid JSON');
      return;
    }
    
    // Send refetch command to page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'REFETCH_QUERY',
      operationName: opName,
      variables
    });
    
    console.log('Refetch sent for:', opName, 'with vars:', variables);
  }
  
  // Execute mutation with variables and refetch all queries
  async executeMutationAndRefetch() {
    if (!this.selectedOperation) return;
    
    const opName = this.selectedOperation.operationName;
    const varsText = document.getElementById('variablesEditor').value;
    
    let variables;
    try {
      variables = JSON.parse(varsText);
    } catch (e) {
      alert('Invalid JSON');
      return;
    }
    
    // Send execute mutation + refetch command to page
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'EXECUTE_MUTATION_AND_REFETCH',
      operationName: opName,
      variables
    });
    
    console.log('Execute mutation + refetch sent for:', opName, 'with vars:', variables);
  }
  
  // Set error and apply immediately
  async setErrorAndApply() {
    if (!this.selectedOperation) return;
    
    const errorData = {
      __error: true,
      errors: [
        {
          message: "Something went wrong",
          extensions: {
            code: "INTERNAL_SERVER_ERROR"
          }
        }
      ],
      data: null
    };
    
    // Update editor
    document.getElementById('dataEditor').value = JSON.stringify(errorData, null, 2);
    document.getElementById('mockEnabled').checked = true;
    
    // Apply immediately
    const opName = this.selectedOperation.operationName;
    const ruleId = this.mocks.get(opName)?.ruleId || `mock-${opName}-${Date.now()}`;
    const rule = {
      id: ruleId,
      name: `Mock: ${opName}`,
      enabled: true,
      operationName: opName,
      operationType: this.selectedOperation.operationType || 'any',
      modifyResponse: errorData
    };
    
    await chrome.runtime.sendMessage({ type: 'SET_INTERCEPT_RULE', rule });
    this.mocks.set(opName, { ruleId, data: errorData });
    
    chrome.tabs.sendMessage(this.currentTab.id, {
      type: 'SET_MOCK',
      operationName: opName,
      data: errorData,
      enabled: true
    });
    
    this.renderOperations();
    console.log('⚠️ Error mock applied for:', opName);
  }
  
  escape(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
    new ApolloInterceptorPopup();
});
