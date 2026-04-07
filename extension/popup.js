function getApiBase() {
  return new Promise(resolve => {
    chrome.storage.local.get(['apiBase'], result => {
      resolve(result.apiBase || 'http://localhost:3001/api');
    });
  });
}

function setApiBase(url) {
  return new Promise(resolve => {
    chrome.storage.local.set({ apiBase: url }, resolve);
  });
}

let API_BASE = 'http://localhost:3001/api';

async function updateApiBase() {
  API_BASE = await getApiBase();
}

async function api(endpoint, options = {}) {
  const token = await getToken();
  
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` })
    }
  };

  console.log('API call:', endpoint, config);
  
  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const text = await response.text();
    console.log('API response:', response.status, text.substring(0, 200));
    
    if (!text) {
      throw new Error('Empty response');
    }
    
    const data = JSON.parse(text);
    
    if (!response.ok) {
      throw new Error(data.error || `Request failed: ${response.status}`);
    }
    
    return data;
  } catch (err) {
    console.error('API error:', err);
    throw err;
  }
}

function getToken() {
  return new Promise(resolve => {
    chrome.storage.local.get(['bughive_token'], result => {
      resolve(result.bughive_token);
    });
  });
}

function setToken(token) {
  return new Promise(resolve => {
    chrome.storage.local.set({ bughive_token: token }, resolve);
  });
}

function getUser() {
  return new Promise(resolve => {
    chrome.storage.local.get(['bughive_user'], result => {
      resolve(result.bughive_user);
    });
  });
}

function setUser(user) {
  return new Promise(resolve => {
    chrome.storage.local.set({ bughive_user: user }, resolve);
  });
}

function getFeedbackMode() {
  return new Promise(resolve => {
    chrome.storage.local.get(['feedbackMode'], result => {
      resolve(result.feedbackMode || false);
    });
  });
}

function setFeedbackMode(enabled) {
  return new Promise(resolve => {
    chrome.storage.local.set({ feedbackMode: enabled }, () => {
      resolve();
    });
  });
}

function sendToActiveTab(message) {
  return new Promise(resolve => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (!tabs[0]) {
        console.log('[BugHive Popup] No active tab found');
        resolve(false);
        return;
      }

      let responded = false;
      const timeout = setTimeout(() => {
        if (!responded) {
          responded = true;
          console.log('[BugHive Popup] Message timeout:', message.type, 'tab:', tabs[0].id);
          resolve(false);
        }
      }, 3000);

      try {
        chrome.tabs.sendMessage(tabs[0].id, message, (response) => {
          if (responded) return;
          responded = true;
          clearTimeout(timeout);

          if (chrome.runtime.lastError) {
            console.log('[BugHive Popup] Send error:', chrome.runtime.lastError.message);
            resolve(false);
          } else {
            console.log('[BugHive Popup] Message sent:', message.type, 'response:', response);
            resolve(true);
          }
        });
      } catch (err) {
        if (!responded) {
          responded = true;
          clearTimeout(timeout);
          console.log('[BugHive Popup] Send exception:', err.message);
          resolve(false);
        }
      }
    });
  });
}

async function sendWithRetry(message, retries = 2) {
  for (let i = 0; i <= retries; i++) {
    const sent = await sendToActiveTab(message);
    if (sent) return true;
    if (i < retries) {
      await new Promise(r => setTimeout(r, 500));
    }
  }
  console.log('[BugHive Popup] Failed to send after retries:', message.type);
  return false;
}

function getViewMode() {
  return new Promise(resolve => {
    chrome.storage.local.get(['viewMode'], result => {
      resolve(result.viewMode || false);
    });
  });
}

function getShowClosedBugs() {
  return new Promise(resolve => {
    chrome.storage.local.get(['showClosedBugs'], result => {
      resolve(result.showClosedBugs || false);
    });
  });
}

function setShowClosedBugs(enabled) {
  return new Promise(resolve => {
    chrome.storage.local.set({ showClosedBugs: enabled }, () => {
      resolve();
    });
  });
}

function getTheme() {
  return new Promise(resolve => {
    chrome.storage.local.get(['theme'], result => {
      resolve(result.theme || 'dark');
    });
  });
}

function setTheme(theme) {
  return new Promise(resolve => {
    chrome.storage.local.set({ theme: theme }, () => {
      applyTheme(theme);
      chrome.runtime.sendMessage({ type: 'SET_THEME', theme: theme });
      resolve();
    });
  });
}

function applyTheme(theme) {
  if (theme === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
    document.getElementById('darkThemeBtn').classList.remove('active');
    document.getElementById('lightThemeBtn').classList.add('active');
  } else {
    document.documentElement.removeAttribute('data-theme');
    document.getElementById('darkThemeBtn').classList.add('active');
    document.getElementById('lightThemeBtn').classList.remove('active');
  }
}

function setViewMode(enabled) {
  return new Promise(resolve => {
    chrome.storage.local.set({ viewMode: enabled }, async () => {
      const projectId = await getSelectedProject();
      chrome.runtime.sendMessage({ type: 'TOGGLE_VIEW_MODE', enabled, projectId }).catch(() => {});
      resolve();
    });
  });
}

function getSelectedProject() {
  return new Promise(resolve => {
    chrome.storage.local.get(['selectedProject'], result => {
      resolve(result.selectedProject || '');
    });
  });
}

function setSelectedProject(projectId) {
  return new Promise(resolve => {
    chrome.storage.local.set({ selectedProject: projectId }, resolve);
  });
}

async function loadProjects() {
  try {
    console.log('Loading projects...');
    const data = await api('/projects');
    console.log('Projects loaded:', data);
    return data.projects || [];
  } catch (err) {
    console.error('Failed to load projects:', err);
    return [];
  }
}

async function init() {
  await updateApiBase();
  console.log('Popup init starting...');
  console.log('API Base:', API_BASE);
  try {
    const user = await getUser();
    console.log('Got user from storage:', user);
    const feedbackMode = await getFeedbackMode();
    const viewMode = await getViewMode();
    const showClosedBugs = await getShowClosedBugs();
    const selectedProject = await getSelectedProject();
    const theme = await getTheme();
    console.log('State:', { feedbackMode, viewMode, showClosedBugs, selectedProject, theme });

    applyTheme(theme);

    if (user) {
      showLoggedIn(user);
      const role = (user.role || 'tester').toLowerCase();
      const projects = await loadProjects();
      populateProjects(projects, selectedProject);

      if (role === 'tester') {
        if (feedbackMode) {
          enableFeedbackMode();
          sendWithRetry({ type: 'TOGGLE_FEEDBACK_MODE', enabled: true, projectId: selectedProject });
        }
      } else {
        if (viewMode) {
          enableViewMode();
          sendWithRetry({ type: 'TOGGLE_VIEW_MODE', enabled: true, projectId: selectedProject });
        }
        if (showClosedBugs) {
          enableShowClosedMode();
          sendToActiveTab({ type: 'SET_SHOW_CLOSED', enabled: true });
        }
      }

      sendToActiveTab({ type: 'SET_USER_ROLE', role: role });
    }
    console.log('Popup init complete');
  } catch (err) {
    console.error('Init error:', err);
    document.getElementById('loginError').textContent = 'Error: ' + err.message;
    document.getElementById('loginError').style.display = 'block';
  }
}

function showLoggedIn(user) {
  console.log('showLoggedIn called with user:', user);
  document.getElementById('loginSection').style.display = 'none';
  document.getElementById('loggedInSection').style.display = 'block';
  document.getElementById('loggedInSection').classList.add('active');
  document.getElementById('userName').textContent = user.name;

  const role = (user.role || 'tester').toLowerCase();
  document.getElementById('userRole').textContent = role.charAt(0).toUpperCase() + role.slice(1);
  document.getElementById('userAvatar').textContent = user.name.charAt(0).toUpperCase();

  document.getElementById('testerSection').style.display = 'none';
  document.getElementById('developerSection').style.display = 'none';

  if (role === 'tester') {
    document.getElementById('testerSection').style.display = 'block';
  } else {
    document.getElementById('developerSection').style.display = 'block';
  }

  console.log('Logged in as', role, '- showing appropriate section');
}

function populateProjects(projects, selectedId) {
  const select = document.getElementById('projectSelect');
  select.innerHTML = '<option value="">Select a project...</option>';
  
  projects.forEach(p => {
    const option = document.createElement('option');
    option.value = p.id;
    option.textContent = p.name;
    if (p.id === selectedId) option.selected = true;
    select.appendChild(option);
  });
}

function enableFeedbackMode() {
  document.getElementById('feedbackToggle').classList.add('active');
  document.getElementById('statusDot').classList.add('active');
  document.getElementById('statusText').textContent = 'Click anywhere to mark a bug';
}

function disableFeedbackMode() {
  document.getElementById('feedbackToggle').classList.remove('active');
  document.getElementById('statusDot').classList.remove('active');
  document.getElementById('statusText').textContent = 'Ready';
}

function enableViewMode() {
  document.getElementById('viewToggle').classList.add('active');
}

function disableViewMode() {
  document.getElementById('viewToggle').classList.remove('active');
}

function enableShowClosedMode() {
  document.getElementById('showClosedToggle').classList.add('active');
}

function disableShowClosedMode() {
  document.getElementById('showClosedToggle').classList.remove('active');
}

document.getElementById('loginBtn').addEventListener('click', async () => {
  const email = document.getElementById('email').value;
  const password = document.getElementById('password').value;
  const errorEl = document.getElementById('loginError');
  
  if (!email || !password) {
    errorEl.textContent = 'Please enter email and password';
    errorEl.style.display = 'block';
    return;
  }
  
  try {
    const data = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    
    await setToken(data.token);
    await setUser(data.user);
    errorEl.style.display = 'none';
    
    showLoggedIn(data.user);
    const projects = await loadProjects();
    populateProjects(projects, '');

    const role = (data.user.role || 'tester').toLowerCase();
    sendWithRetry({ type: 'SET_USER_ROLE', role: role });
  } catch (err) {
    errorEl.textContent = err.message;
    errorEl.style.display = 'block';
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  console.log('Logout clicked');
  await setFeedbackMode(false);
  await setViewMode(false);
  await setShowClosedBugs(false);
  await chrome.storage.local.clear();
  disableFeedbackMode();
  disableViewMode();
  disableShowClosedMode();
  document.getElementById('testerSection').style.display = 'none';
  document.getElementById('developerSection').style.display = 'none';
  document.getElementById('loggedInSection').style.display = 'none';
  document.getElementById('loggedInSection').classList.remove('active');
  document.getElementById('loginSection').style.display = 'flex';
  document.getElementById('email').value = '';
  document.getElementById('password').value = '';
  sendToActiveTab({ type: 'SET_USER_ROLE', role: null });
  sendToActiveTab({ type: 'TOGGLE_FEEDBACK_MODE', enabled: false });
  sendToActiveTab({ type: 'TOGGLE_VIEW_MODE', enabled: false });
  console.log('Logged out, login section should be visible');
});

document.getElementById('feedbackToggle').addEventListener('click', async () => {
  const projectId = await getSelectedProject();
  if (!projectId) {
    alert('Please select a project first');
    return;
  }
  
  const toggle = document.getElementById('feedbackToggle');
  const isEnabled = toggle.classList.contains('active');
  
  if (isEnabled) {
    await setFeedbackMode(false);
    disableFeedbackMode();
    sendWithRetry({ type: 'TOGGLE_FEEDBACK_MODE', enabled: false });
  } else {
    await setFeedbackMode(true);
    enableFeedbackMode();
    const sent = await sendWithRetry({ type: 'TOGGLE_FEEDBACK_MODE', enabled: true, projectId });
    if (!sent) {
      document.getElementById('statusText').textContent = 'Reload page to enable marking';
    }
  }
});

document.getElementById('viewToggle').addEventListener('click', async () => {
  const projectId = await getSelectedProject();
  if (!projectId) {
    alert('Please select a project first');
    return;
  }
  
  const toggle = document.getElementById('viewToggle');
  const isEnabled = toggle.classList.contains('active');
  
  if (isEnabled) {
    await setViewMode(false);
    disableViewMode();
    sendWithRetry({ type: 'TOGGLE_VIEW_MODE', enabled: false });
  } else {
    await setViewMode(true);
    enableViewMode();
    sendWithRetry({ type: 'TOGGLE_VIEW_MODE', enabled: true, projectId });
  }
});

document.getElementById('showClosedToggle').addEventListener('click', async () => {
  const toggle = document.getElementById('showClosedToggle');
  const isEnabled = toggle.classList.contains('active');

  if (isEnabled) {
    await setShowClosedBugs(false);
    disableShowClosedMode();
    sendToActiveTab({ type: 'SET_SHOW_CLOSED', enabled: false });
  } else {
    await setShowClosedBugs(true);
    enableShowClosedMode();
    sendToActiveTab({ type: 'SET_SHOW_CLOSED', enabled: true });
  }
});

document.getElementById('projectSelect').addEventListener('change', async (e) => {
  await setSelectedProject(e.target.value);

  const user = await getUser();
  const role = user ? (user.role || 'tester').toLowerCase() : 'tester';

  if (role === 'tester') {
    if (await getFeedbackMode() && !e.target.value) {
      await setFeedbackMode(false);
      disableFeedbackMode();
    }
  } else {
    if (e.target.value) {
      await setViewMode(true);
      enableViewMode();
      sendWithRetry({ type: 'TOGGLE_VIEW_MODE', enabled: true, projectId: e.target.value });
    } else {
      await setViewMode(false);
      disableViewMode();
      sendWithRetry({ type: 'TOGGLE_VIEW_MODE', enabled: false });
    }
  }

  sendToActiveTab({ type: 'REFRESH_MARKERS' });
});

document.getElementById('darkThemeBtn').addEventListener('click', () => {
  setTheme('dark');
  sendToActiveTab({ type: 'SET_THEME', theme: 'dark' });
});

document.getElementById('lightThemeBtn').addEventListener('click', () => {
  setTheme('light');
  sendToActiveTab({ type: 'SET_THEME', theme: 'light' });
});

document.getElementById('saveApiUrlBtn').addEventListener('click', async () => {
  const url = document.getElementById('apiUrlInput').value.trim();
  if (url) {
    await setApiBase(url);
    API_BASE = url;
    document.getElementById('statusText').textContent = 'API URL saved';
  }
});

async function loadApiUrlSettings() {
  const apiBase = await getApiBase();
  document.getElementById('apiUrlInput').value = apiBase;
}

init().then(() => {
  loadApiUrlSettings();
});
