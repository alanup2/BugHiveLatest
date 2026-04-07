chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[BugHive Background] Received:', message.type);
  
  if (message.type === 'CAPTURE_SCREENSHOT') {
    chrome.tabs.query({ active: true, currentWindow: true }, async (tabs) => {
      console.log('[BugHive Background] Tabs:', tabs);
      
      if (!tabs || !tabs[0]) {
        console.log('[BugHive Background] No tabs found');
        sendResponse({ error: 'No active tab' });
        return;
      }

      try {
        console.log('[BugHive Background] Capturing tab:', tabs[0].id);
        const dataUrl = await chrome.tabs.captureVisibleTab(tabs[0].windowId, {
          format: 'png',
          quality: 80
        });
        console.log('[BugHive Background] Captured, length:', dataUrl.length);
        sendResponse({ dataUrl });
      } catch (err) {
        console.log('[BugHive Background] Capture error:', err);
        sendResponse({ error: err.message });
      }
    });
    return true;
  }
  
  if (message.type === 'UPLOAD_SCREENSHOT') {
    const { base64Data, token } = message;
    console.log('[BugHive Background] Uploading screenshot...');
    
    fetch('http://localhost:3001/api/upload/screenshot', {
      method: 'POST',
      headers: { 
        Authorization: `Bearer ${token}`
      },
      body: message.formData
    })
    .then(response => {
      console.log('[BugHive Background] Upload response:', response.status);
      if (!response.ok) {
        throw new Error(`Upload failed: ${response.status}`);
      }
      return response.text().then(text => text ? JSON.parse(text) : null);
    })
    .then(data => {
      console.log('[BugHive Background] Upload success:', data);
      sendResponse({ success: true, data });
    })
    .catch(err => {
      console.log('[BugHive Background] Upload error:', err);
      sendResponse({ error: err.message });
    });
    
    return true;
  }
  
  if (message.type === 'CREATE_FEEDBACK') {
    console.log('[BugHive Background] Creating feedback...');
    
    fetch('http://localhost:3001/api/feedback', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${message.token}`
      },
      body: JSON.stringify(message.feedbackData)
    })
    .then(response => {
      console.log('[BugHive Background] Feedback response:', response.status);
      if (!response.ok) {
        throw new Error(`Feedback creation failed: ${response.status}`);
      }
      return response.text().then(text => text ? JSON.parse(text) : null);
    })
    .then(data => {
      console.log('[BugHive Background] Feedback created:', data);
      sendResponse({ success: true, data });
    })
    .catch(err => {
      console.log('[BugHive Background] Feedback error:', err);
      sendResponse({ error: err.message });
    });
    
    return true;
  }
  
  if (message.type === 'TOGGLE_FEEDBACK_MODE') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { type: 'TOGGLE_FEEDBACK_MODE', enabled: message.enabled, projectId: message.projectId }).catch(err => {
          console.log('[BugHive Background] Error sending to tab:', err.message);
        });
      }
    });
  }
  
  if (message.type === 'TOGGLE_VIEW_MODE') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { type: 'TOGGLE_VIEW_MODE', enabled: message.enabled, projectId: message.projectId }).catch(err => {
          console.log('[BugHive Background] Error sending to tab:', err.message);
        });
      }
    });
  }
  
  if (message.type === 'SET_ISSUE_TYPE') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { type: 'SET_ISSUE_TYPE', issueType: message.issueType }).catch(err => {
          console.log('[BugHive Background] Error sending to tab:', err.message);
        });
      }
    });
  }
  
  if (message.type === 'SET_THEME') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        chrome.tabs.sendMessage(tabs[0].id, { type: 'SET_THEME', theme: message.theme }).catch(err => {
          console.log('[BugHive Background] Error sending to tab:', err.message);
        });
      }
    });
  }
});
