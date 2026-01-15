// Apollo GraphQL Interceptor - Injected Script
// Uses window.__APOLLO_CLIENT__ for deep integration

(function() {
  'use strict';
  
  const INTERCEPTOR_ID = 'apollo-gql-interceptor';
  
  if (window[INTERCEPTOR_ID]) return;
  window[INTERCEPTOR_ID] = true;
  
  // Store
  const mockResponses = new Map(); // operationName -> mock data
  const mockVariables = new Map(); // operationName -> variables override
  const operationData = new Map(); // operationName -> { data, query, variables }
  let interceptorEnabled = true;
  let apolloClient = null;
  let originalQuery = null;
  let originalMutate = null;
  
  // Safe clone - removes non-serializable data
  function safeClone(obj) {
    if (obj === null || obj === undefined) return obj;
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (e) {
      return stripNonSerializable(obj);
    }
  }
  
  function stripNonSerializable(obj, seen = new WeakSet()) {
    if (obj === null || obj === undefined) return obj;
    if (typeof obj !== 'object') return obj;
    
    if (seen.has(obj)) return '[Circular]';
    seen.add(obj);
    
    if (Array.isArray(obj)) {
      return obj.map(item => stripNonSerializable(item, seen));
    }
    
    const result = {};
    for (const key of Object.keys(obj)) {
      const value = obj[key];
      if (typeof value === 'function') continue;
      if (typeof value === 'symbol') continue;
      if (value instanceof Error) {
        result[key] = { message: value.message, name: value.name };
        continue;
      }
      result[key] = stripNonSerializable(value, seen);
    }
    return result;
  }
  
  function sendMessage(type, data) {
    try {
      window.postMessage({
        source: 'apollo-interceptor-inject',
        type,
        ...safeClone(data)
      }, '*');
    } catch (e) {
      // Ignore extension context errors
      if (e.message?.includes('Extension context invalidated')) return;
      if (e.message?.includes('postMessage')) return;
      console.error('[Apollo Interceptor] Error:', e);
    }
  }
  
  // Pending mocks to apply when we have queryDoc
  const pendingLiveMocks = new Map();
  
  // Try to apply mock as Live (write to cache)
  function applyMockLive(operationName, data) {
    if (!apolloClient) {
      pendingLiveMocks.set(operationName, data);
      return false;
    }
    
    const stored = operationData.get(operationName);
    if (!stored || !stored.queryDoc) {
      // No queryDoc yet - save for later
      pendingLiveMocks.set(operationName, data);
      console.log('[Apollo Interceptor] ⏳ Mock pending (no queryDoc yet):', operationName);
      return false;
    }
    
    try {
      apolloClient.writeQuery({
        query: stored.queryDoc,
        variables: stored.variables || {},
        data: data
      });
      console.log('[Apollo Interceptor] ✨ Mock applied LIVE:', operationName);
      pendingLiveMocks.delete(operationName);
      return true;
    } catch (e) {
      console.log('[Apollo Interceptor] Could not apply live, will mock next request:', operationName);
      return false;
    }
  }
  
  // Apply all pending live mocks (called when we get new queryDoc)
  function applyPendingMocks(operationName) {
    const pendingData = pendingLiveMocks.get(operationName);
    if (pendingData) {
      applyMockLive(operationName, pendingData);
    }
  }
  
  // Listen for messages from content script
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    const message = event.data;
    if (!message || message.source !== 'apollo-interceptor-content') return;
    
    if (message.type === 'SET_MOCK') {
      const { operationName, data, enabled } = message;
      if (enabled && data) {
        const safeData = safeClone(data);
        mockResponses.set(operationName, { data: safeData, operationType: 'any' });
        console.log('[Apollo Interceptor] 🎭 Mock Response SET for:', operationName);
        
        // Try to apply immediately as Live
        applyMockLive(operationName, safeData);
      } else {
        mockResponses.delete(operationName);
        pendingLiveMocks.delete(operationName);
        console.log('[Apollo Interceptor] 🎭 Mock Response REMOVED for:', operationName);
      }
      return;
    }
    
    if (message.type === 'SET_MOCK_VARIABLES') {
      const { operationName, variables, enabled } = message;
      if (enabled && variables) {
        mockVariables.set(operationName, safeClone(variables));
        console.log('[Apollo Interceptor] 📝 Mock Variables SET for:', operationName, variables);
      } else {
        mockVariables.delete(operationName);
        console.log('[Apollo Interceptor] 📝 Mock Variables REMOVED for:', operationName);
      }
      return;
    }
    
    if (message.type === 'UPDATE_CACHE') {
      // Update Apollo cache directly - REAL-TIME update!
      const { operationName, data } = message;
      updateApolloCache(operationName, data);
      return;
    }
    
    if (message.type === 'ENABLED_CHANGED') {
      interceptorEnabled = message.enabled;
      return;
    }
    
    if (message.type === 'REFETCH_QUERY') {
      const { operationName, variables } = message;
      refetchQuery(operationName, variables);
      return;
    }
    
    if (message.type === 'REFETCH_QUERIES') {
      // Refetch specified queries or all
      const { queryNames } = message;
      refetchQueries(queryNames);
      return;
    }
    
    if (message.type === 'EXECUTE_MUTATION_AND_REFETCH') {
      const { operationName, variables } = message;
      executeMutationAndRefetch(operationName, variables);
      return;
    }
  });
  
  // Execute mutation with variables and then refetch all queries
  function executeMutationAndRefetch(operationName, variables) {
    if (!apolloClient) {
      console.error('[Apollo Interceptor] No Apollo Client');
      return;
    }
    
    const stored = operationData.get(operationName);
    if (!stored || !stored.queryDoc) {
      console.error('[Apollo Interceptor] No mutation document for:', operationName);
      return;
    }
    
    console.log('[Apollo Interceptor] 🚀 Executing mutation:', operationName, 'with vars:', variables);
    
    // Use original mutate to bypass mock
    const mutateFn = originalMutate || apolloClient.mutate.bind(apolloClient);
    
    mutateFn({
      mutation: stored.queryDoc,
      variables: variables
    }).then(result => {
      console.log('[Apollo Interceptor] ✅ Mutation complete:', operationName, result.data);
      
      // Report
      reportOperation(operationName, 'mutation', stored.queryDoc, variables, result.data, 'mutation-executed');
      
      // Now refetch all queries
      console.log('[Apollo Interceptor] 🔄 Refetching all queries...');
      setTimeout(() => refetchQueries(), 100);
      
    }).catch(err => {
      console.error('[Apollo Interceptor] ❌ Mutation error:', err);
    });
  }
  
  // Refetch query with new variables
  function refetchQuery(operationName, variables) {
    if (!apolloClient) {
      console.error('[Apollo Interceptor] No Apollo Client for refetch');
      return;
    }
    
    const stored = operationData.get(operationName);
    if (!stored || !stored.queryDoc) {
      console.error('[Apollo Interceptor] No query document for refetch:', operationName);
      return;
    }
    
    console.log('[Apollo Interceptor] 🔄 Refetching:', operationName, 'with vars:', variables);
    
    // Use original query to bypass our mock hook
    const queryFn = originalQuery || apolloClient.query.bind(apolloClient);
    
    queryFn({
      query: stored.queryDoc,
      variables: variables,
      fetchPolicy: 'network-only' // Force network request
    }).then(result => {
      console.log('[Apollo Interceptor] ✅ Refetch complete:', operationName, result.data);
      
      // Write result to cache with ORIGINAL variables so UI updates
      try {
        apolloClient.writeQuery({
          query: stored.queryDoc,
          variables: stored.variables || {}, // Use original variables for cache key
          data: result.data
        });
        console.log('[Apollo Interceptor] 💾 Cache updated with refetch result');
        
        // Also update stored data
        stored.data = safeClone(result.data);
        operationData.set(operationName, stored);
        
        // Report operation
        reportOperation(operationName, 'query', stored.queryDoc, variables, result.data, 'refetch');
      } catch (e) {
        console.error('[Apollo Interceptor] Cache write error:', e);
      }
    }).catch(err => {
      console.error('[Apollo Interceptor] ❌ Refetch error:', err);
    });
  }
  
  // Refetch multiple queries (or all if no names specified)
  function refetchQueries(queryNames) {
    if (!apolloClient) {
      console.error('[Apollo Interceptor] No Apollo Client');
      return;
    }
    
    // Get all query names if not specified
    const toRefetch = queryNames || Array.from(operationData.keys()).filter(name => {
      const stored = operationData.get(name);
      return stored?.operationType === 'query' && stored?.queryDoc;
    });
    
    console.log('[Apollo Interceptor] 🔄 Refetching queries:', toRefetch);
    
    toRefetch.forEach(name => {
      const stored = operationData.get(name);
      if (stored?.queryDoc) {
        const queryFn = originalQuery || apolloClient.query.bind(apolloClient);
        
        queryFn({
          query: stored.queryDoc,
          variables: stored.variables || {},
          fetchPolicy: 'network-only'
        }).then(result => {
          console.log('[Apollo Interceptor] ✅ Refetched:', name);
          
          // Write to cache
          apolloClient.writeQuery({
            query: stored.queryDoc,
            variables: stored.variables || {},
            data: result.data
          });
          
          stored.data = safeClone(result.data);
          operationData.set(name, stored);
        }).catch(err => {
          console.error('[Apollo Interceptor] ❌ Refetch error for', name, err);
        });
      }
    });
  }
  
  // UPDATE APOLLO CACHE DIRECTLY - components will re-render!
  function updateApolloCache(operationName, newData) {
    if (!apolloClient) {
      console.error('[Apollo Interceptor] No Apollo Client');
      return false;
    }
    
    const stored = operationData.get(operationName);
    if (!stored || !stored.queryDoc) {
      console.error('[Apollo Interceptor] No query document for:', operationName);
      return false;
    }
    
    try {
      apolloClient.writeQuery({
        query: stored.queryDoc,
        variables: stored.variables || {},
        data: newData
      });
      
      console.log('[Apollo Interceptor] ✨ Cache updated for:', operationName);
      
      // Update stored data
      stored.data = safeClone(newData);
      operationData.set(operationName, stored);
      
      return true;
    } catch (e) {
      console.error('[Apollo Interceptor] Cache update error:', e);
      return false;
    }
  }
  
  // Check for mock response
  function getMock(operationName) {
    if (!interceptorEnabled) return null;
    if (mockResponses.has(operationName)) return mockResponses.get(operationName);
    if (mockResponses.has('*')) return mockResponses.get('*');
    return null;
  }
  
  // Get mock variables (merges with original)
  function getMockVariables(operationName, originalVars) {
    if (!interceptorEnabled) return originalVars;
    
    let mockVars = null;
    if (mockVariables.has(operationName)) {
      mockVars = mockVariables.get(operationName);
    } else if (mockVariables.has('*')) {
      mockVars = mockVariables.get('*');
    }
    
    if (mockVars) {
      // Merge: mock overrides original
      const merged = { ...originalVars, ...mockVars };
      console.log('[Apollo Interceptor] 📝 Variables modified for:', operationName, merged);
      return merged;
    }
    
    return originalVars;
  }
  
  // Report operation with data
  function reportOperation(operationName, operationType, queryDoc, variables, data, source) {
    const safeData = safeClone(data);
    const queryString = printQuery(queryDoc);
    
    // Store for cache updates
    operationData.set(operationName, {
      data: safeData,
      queryDoc: queryDoc, // Keep original for writeQuery
      queryString,
      variables: safeClone(variables) || {},
      operationType
    });
    
    // Try to apply any pending mocks now that we have queryDoc
    applyPendingMocks(operationName);
    
    sendMessage('OPERATION_DETECTED', {
      operation: {
        operationName,
        operationType,
        query: queryString,
        variables: safeClone(variables) || {},
        data: safeData,
        url: window.location.href,
        source,
        timestamp: Date.now()
      }
    });
  }
  
  function getOperationName(document) {
    try {
      if (document?.definitions) {
        for (const def of document.definitions) {
          if (def.kind === 'OperationDefinition' && def.name) {
            return def.name.value;
          }
        }
      }
    } catch (e) {}
    return 'Unknown';
  }
  
  function printQuery(document) {
    try {
      if (document?.loc?.source) return document.loc.source.body;
      return '';
    } catch (e) {
      return '';
    }
  }
  
  // Hook Apollo Client
  function hookApolloClient(client) {
    if (!client || apolloClient === client) return;
    apolloClient = client;
    
    console.log('[Apollo Interceptor] 🎯 Apollo Client connected!');
    
    sendMessage('APOLLO_CONNECTED', { connected: true });
    
    // Try to apply all pending live mocks
    setTimeout(() => {
      for (const [opName, data] of pendingLiveMocks) {
        applyMockLive(opName, data);
      }
    }, 100);
    
    // Hook query
    if (client.query && !originalQuery) {
      originalQuery = client.query.bind(client);
      
      client.query = async function(options) {
        const operationName = getOperationName(options.query);
        
        // Apply mock variables
        const variables = getMockVariables(operationName, options.variables || {});
        const modifiedOptions = { ...options, variables };
        
        console.log('[Apollo Interceptor] 📤 Query:', operationName);
        
        const mock = getMock(operationName);
        if (mock) {
          console.log('[Apollo Interceptor] 🎭 Returning mock for:', operationName);
          
          // Check if it's an error mock
          if (mock.data?.__error) {
            console.log('[Apollo Interceptor] ❌ Returning mock ERROR for:', operationName);
            const error = new Error(mock.data.errors?.[0]?.message || 'Mocked error');
            error.graphQLErrors = mock.data.errors || [];
            reportOperation(operationName, 'query', options.query, variables, mock.data, 'query-mock-error');
            throw error;
          }
          
          const mockResult = { data: safeClone(mock.data), loading: false, networkStatus: 7 };
          reportOperation(operationName, 'query', options.query, variables, mock.data, 'query-mock');
          return mockResult;
        }
        
        const result = await originalQuery(modifiedOptions);
        reportOperation(operationName, 'query', options.query, variables, result.data, 'query');
        return result;
      };
    }
    
    // Hook mutate
    if (client.mutate && !originalMutate) {
      originalMutate = client.mutate.bind(client);
      
      client.mutate = async function(options) {
        const operationName = getOperationName(options.mutation);
        
        // Apply mock variables
        const variables = getMockVariables(operationName, options.variables || {});
        const modifiedOptions = { ...options, variables };
        
        console.log('[Apollo Interceptor] 📤 Mutation:', operationName);
        
        const mock = getMock(operationName);
        if (mock) {
          console.log('[Apollo Interceptor] 🎭 Returning mock for:', operationName);
          
          // Check if it's an error mock
          if (mock.data?.__error) {
            console.log('[Apollo Interceptor] ❌ Returning mock ERROR for:', operationName);
            const error = new Error(mock.data.errors?.[0]?.message || 'Mocked error');
            error.graphQLErrors = mock.data.errors || [];
            reportOperation(operationName, 'mutation', options.mutation, variables, mock.data, 'mutation-mock-error');
            throw error;
          }
          
          const mockResult = { data: safeClone(mock.data) };
          reportOperation(operationName, 'mutation', options.mutation, variables, mock.data, 'mutation-mock');
          return mockResult;
        }
        
        const result = await originalMutate(modifiedOptions);
        reportOperation(operationName, 'mutation', options.mutation, variables, result.data, 'mutation');
        return result;
      };
    }
    
    // Hook watchQuery for useQuery
    if (client.watchQuery) {
      const originalWatchQuery = client.watchQuery.bind(client);
      
      client.watchQuery = function(options) {
        const operationName = getOperationName(options.query);
        
        // Apply mock variables
        const variables = getMockVariables(operationName, options.variables || {});
        const modifiedOptions = { ...options, variables };
        
        console.log('[Apollo Interceptor] 👀 WatchQuery:', operationName);
        
        const observable = originalWatchQuery(modifiedOptions);
        
        const originalSubscribe = observable.subscribe.bind(observable);
        observable.subscribe = function(observerOrNext, onError, onComplete) {
          const observer = typeof observerOrNext === 'function' 
            ? { next: observerOrNext, error: onError, complete: onComplete }
            : observerOrNext;
          
          const wrappedObserver = {
            ...observer,
            next: (result) => {
              try {
                const mock = getMock(operationName);
                if (mock) {
                  // Check if it's an error mock
                  if (mock.data?.__error) {
                    console.log('[Apollo Interceptor] ❌ Injecting mock ERROR into watchQuery:', operationName);
                    const error = new Error(mock.data.errors?.[0]?.message || 'Mocked error');
                    error.graphQLErrors = mock.data.errors || [];
                    reportOperation(operationName, 'query', options.query, options.variables, mock.data, 'watchQuery-mock-error');
                    if (observer.error) observer.error(error);
                    return;
                  }
                  
                  console.log('[Apollo Interceptor] 🎭 Injecting mock into watchQuery:', operationName);
                  const mockedResult = { ...result, data: safeClone(mock.data), loading: false };
                  reportOperation(operationName, 'query', options.query, options.variables, mock.data, 'watchQuery-mock');
                  if (observer.next) observer.next(mockedResult);
                  return;
                }
                
                if (result.data) {
                  reportOperation(operationName, 'query', options.query, options.variables, result.data, 'watchQuery');
                }
              } catch (e) {
                console.error('[Apollo Interceptor] Error in watchQuery observer:', e);
              }
              if (observer.next) observer.next(result);
            }
          };
          
          return originalSubscribe(wrappedObserver);
        };
        
        return observable;
      };
    }
  }
  
  // Watch for Apollo Client
  function watchForApollo() {
    if (window.__APOLLO_CLIENT__) {
      hookApolloClient(window.__APOLLO_CLIENT__);
      return;
    }
    
    let _apolloClient = null;
    try {
      Object.defineProperty(window, '__APOLLO_CLIENT__', {
        get() { return _apolloClient; },
        set(client) {
          _apolloClient = client;
          if (client) hookApolloClient(client);
        },
        configurable: true
      });
    } catch (e) {
      const interval = setInterval(() => {
        if (window.__APOLLO_CLIENT__) {
          hookApolloClient(window.__APOLLO_CLIENT__);
          clearInterval(interval);
        }
      }, 500);
      setTimeout(() => clearInterval(interval), 30000);
    }
  }
  
  // Also hook fetch for fallback
  const originalFetch = window.fetch;
  window.fetch = async function(input, init = {}) {
    const url = typeof input === 'string' ? input : input.url;
    
    if (isGraphQLEndpoint(url) && init.method === 'POST' && init.body) {
      try {
        const body = JSON.parse(init.body);
        const operationName = body.operationName || 'Unknown';
        const operationType = detectOperationType(body.query);
        
        const mock = getMock(operationName);
        if (mock) {
          console.log('[Apollo Interceptor] 🎭 Mocking fetch:', operationName);
          reportOperation(operationName, operationType, body.query, body.variables, mock.data, 'fetch-mock');
          return new Response(JSON.stringify({ data: mock.data }), {
            status: 200,
            headers: { 'Content-Type': 'application/json' }
          });
        }
        
        const response = await originalFetch.call(this, input, init);
        const cloned = response.clone();
        
        try {
          const json = await cloned.json();
          // Can't do real-time cache update for raw fetch without query doc
          sendMessage('OPERATION_DETECTED', {
            operation: {
              operationName,
              operationType,
              query: body.query,
              variables: body.variables || {},
              data: safeClone(json.data),
              url: window.location.href,
              source: 'fetch',
              timestamp: Date.now()
            }
          });
        } catch (e) {}
        
        return response;
      } catch (e) {}
    }
    
    return originalFetch.call(this, input, init);
  };
  
  function isGraphQLEndpoint(url) {
    const patterns = ['/graphql', '/api/graphql', '/v1/graphql', '/gql'];
    try {
      const urlObj = new URL(url, window.location.origin);
      return patterns.some(p => urlObj.pathname.includes(p));
    } catch { return false; }
  }
  
  function detectOperationType(query) {
    if (!query) return 'query';
    const trimmed = query.trim();
    if (trimmed.startsWith('mutation')) return 'mutation';
    if (trimmed.startsWith('subscription')) return 'subscription';
    return 'query';
  }
  
  watchForApollo();
  
  // Request saved mocks from extension
  setTimeout(() => {
    window.postMessage({
      source: 'apollo-interceptor-inject',
      type: 'REQUEST_MOCKS'
    }, '*');
  }, 200);
  
  // Debug API
  window.__APOLLO_INTERCEPTOR__ = {
    // Response mocks
    getMocks: () => Object.fromEntries(mockResponses),
    setMock: (name, data) => { mockResponses.set(name, { data: safeClone(data), operationType: 'any' }); },
    clearMock: (name) => mockResponses.delete(name),
    clearAllMocks: () => mockResponses.clear(),
    
    // Variables mocks
    getVarMocks: () => Object.fromEntries(mockVariables),
    setVarMock: (name, vars) => { mockVariables.set(name, safeClone(vars)); },
    clearVarMock: (name) => mockVariables.delete(name),
    clearAllVarMocks: () => mockVariables.clear(),
    
    // Data
    getData: (name) => operationData.get(name)?.data,
    getAllData: () => {
      const result = {};
      operationData.forEach((v, k) => result[k] = v.data);
      return result;
    },
    getClient: () => apolloClient,
    
    // Real-time cache update!
    updateCache: (operationName, data) => updateApolloCache(operationName, data),
    update: (operationName, data) => updateApolloCache(operationName, data)
  };
  
  console.log('[Apollo Interceptor] 🚀 Ready. Real-time update: window.__APOLLO_INTERCEPTOR__.update("QueryName", newData)');
})();
