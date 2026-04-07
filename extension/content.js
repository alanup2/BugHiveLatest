(function() {
  'use strict';

  let feedbackMode = false;
  let viewMode = false;
  let showClosedBugs = false;
  let userRole = 'tester';
  let selectedProject = null;
  let isDrawing = false;
  let startX, startY;
  let currentRect = null;
  let markersOverlay = null;
  let feedbackMarkers = [];

  const API_BASE = 'http://localhost:3001/api'; // Change to production URL when deploying

  function log(msg, data) {
    console.log('[BugHive Content]', msg, data || '');
  }

  function getToken() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['bughive_token'], result => {
          resolve(result.bughive_token);
        });
      } catch (err) {
        log('getToken error:', err.message);
        resolve(null);
      }
    });
  }

  function getFeedbackMode() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['feedbackMode'], result => {
          resolve(result.feedbackMode || false);
        });
      } catch (err) {
        log('getFeedbackMode error:', err.message);
        resolve(false);
      }
    });
  }

  function getViewMode() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['viewMode'], result => {
          resolve(result.viewMode || false);
        });
      } catch (err) {
        log('getViewMode error:', err.message);
        resolve(false);
      }
    });
  }

  function getSelectedProject() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['selectedProject'], result => {
          resolve(result.selectedProject || '');
        });
      } catch (err) {
        log('getSelectedProject error:', err.message);
        resolve('');
      }
    });
  }

  function getTheme() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['theme'], result => {
          resolve(result.theme || 'dark');
        });
      } catch (err) {
        log('getTheme error:', err.message);
        resolve('dark');
      }
    });
  }

  function getShowClosedBugs() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['showClosedBugs'], result => {
          resolve(result.showClosedBugs || false);
        });
      } catch (err) {
        log('getShowClosedBugs error:', err.message);
        resolve(false);
      }
    });
  }

  function getUserRole() {
    return new Promise(resolve => {
      try {
        chrome.storage.local.get(['bughive_user'], result => {
          const user = result.bughive_user;
          resolve(user ? (user.role || 'tester').toLowerCase() : 'tester');
        });
      } catch (err) {
        log('getUserRole error:', err.message);
        resolve('tester');
      }
    });
  }

  function applyTheme(theme) {
    const modal = document.getElementById('bughive-modal-overlay');
    if (!modal) return;
    const isLight = theme === 'light';
    modal.style.setProperty('--modal-bg', isLight ? '#ffffff' : '#1f1f3a');
    modal.style.setProperty('--modal-text', isLight ? '#1a1a2e' : '#ffffff');
    modal.style.setProperty('--modal-text-secondary', isLight ? '#6b6b7b' : '#a0a0b8');
    modal.style.setProperty('--modal-accent', '#e94560');
  }

  async function init() {
    feedbackMode = await getFeedbackMode();
    viewMode = await getViewMode();
    showClosedBugs = await getShowClosedBugs();
    userRole = await getUserRole();
    selectedProject = await getSelectedProject();
    const theme = await getTheme();

    log('Init - feedbackMode:', feedbackMode, 'viewMode:', viewMode, 'showClosedBugs:', showClosedBugs, 'userRole:', userRole, 'selectedProject:', selectedProject);

    if (feedbackMode) {
      document.body.style.cursor = 'crosshair';
    }

    if (viewMode) {
      await loadExistingMarkers();
    }

    chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
      log('Received message:', message.type, message);

      if (message.type === 'TOGGLE_FEEDBACK_MODE') {
        feedbackMode = message.enabled;
        if (message.projectId) {
          selectedProject = message.projectId;
        }
        log('TOGGLE_FEEDBACK_MODE:', feedbackMode, 'userRole:', userRole);
        document.body.style.cursor = feedbackMode ? 'crosshair' : 'default';
        if (!feedbackMode) {
          closeModal();
        }
        sendResponse({ ok: true, feedbackMode, userRole });
      } else if (message.type === 'TOGGLE_VIEW_MODE') {
        viewMode = message.enabled;
        if (message.projectId) {
          selectedProject = message.projectId;
        }
        log('TOGGLE_VIEW_MODE:', viewMode);
        if (viewMode) {
          loadExistingMarkers();
        } else {
          removeMarkersOverlay();
        }
        sendResponse({ ok: true });
      } else if (message.type === 'REFRESH_MARKERS') {
        if (viewMode) {
          loadExistingMarkers();
        }
        sendResponse({ ok: true });
      } else if (message.type === 'SET_SHOW_CLOSED') {
        showClosedBugs = message.enabled;
        log('SET_SHOW_CLOSED:', showClosedBugs);
        if (viewMode) {
          loadExistingMarkers();
        }
        sendResponse({ ok: true });
      } else if (message.type === 'SET_USER_ROLE') {
        userRole = message.role || 'tester';
        log('SET_USER_ROLE:', userRole);
        if (userRole !== 'tester' && userRole !== 'admin') {
          feedbackMode = false;
          document.body.style.cursor = 'default';
          closeModal();
        }
        if (userRole !== 'developer' && userRole !== 'admin') {
          removeMarkersOverlay();
        }
        sendResponse({ ok: true, userRole });
      } else if (message.type === 'SET_THEME') {
        applyTheme(message.theme);
        sendResponse({ ok: true });
      } else if (message.type === 'PING') {
        sendResponse({ ok: true, feedbackMode, userRole, ready: true });
      }

      return true;
    });

    try {
      chrome.runtime.sendMessage({ type: 'CONTENT_READY', feedbackMode, userRole });
    } catch (e) {
      log('Could not send CONTENT_READY:', e.message);
    }
  }

  async function loadExistingMarkers() {
    try {
      const token = await getToken();
      const projectId = await getSelectedProject();
      if (!token || !projectId) {
        log('No token or projectId, skipping marker load');
        removeMarkersOverlay();
        return;
      }

      const currentUrl = window.location.href.split('?')[0];
      log('Loading markers for URL:', currentUrl);

      const response = await fetch(
        `${API_BASE}/feedback/by-url?url=${encodeURIComponent(currentUrl)}&projectId=${projectId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (!response.ok) {
        log('API response not ok:', response.status);
        return;
      }

      const text = await response.text();
      const data = text ? JSON.parse(text) : { feedback: [] };
      feedbackMarkers = data.feedback || [];
      log('Loaded', feedbackMarkers.length, 'markers');
      renderMarkers();
    } catch (err) {
      log('Failed to load markers:', err.message);
    }
  }

  function renderMarkers() {
    removeMarkersOverlay();

    let markersToRender = feedbackMarkers;
    if (!showClosedBugs) {
      markersToRender = feedbackMarkers.filter(m => {
        const s = (m.status || 'open').toLowerCase();
        return s !== 'completed' && s !== 'closed';
      });
    }

    if (markersToRender.length === 0) {
      log('No markers to render (filtered count:', feedbackMarkers.length, ')');
      return;
    }

    const container = document.createElement('div');
    container.id = 'bughive-markers-overlay';

    const docHeight = Math.max(
      document.body.scrollHeight,
      document.documentElement.scrollHeight,
      document.body.offsetHeight,
      document.documentElement.offsetHeight,
      document.body.clientHeight,
      document.documentElement.clientHeight
    );
    const docWidth = Math.max(
      document.body.scrollWidth,
      document.documentElement.scrollWidth,
      document.body.offsetWidth,
      document.documentElement.offsetWidth
    );

    container.style.cssText = `
      position: absolute;
      top: 0;
      left: 0;
      width: ${docWidth}px;
      height: ${docHeight}px;
      z-index: 999990;
      pointer-events: none;
    `;

    document.body.appendChild(container);

    markersToRender.forEach((item) => {
      const clickX = parseFloat(item.clickX);
      const clickY = parseFloat(item.clickY);

      if (isNaN(clickX) || isNaN(clickY)) {
        log('Invalid coordinates for marker:', item.id);
        return;
      }

      const color = item.type === 'bug' ? '#e94560' : item.type === 'feedback' ? '#00d9a5' : '#6495ed';

      const marker = document.createElement('div');
      marker.className = 'bughive-marker';
      marker.setAttribute('data-marker-id', item.id);
      marker.style.cssText = `
        position: absolute;
        left: ${clickX}px;
        top: ${clickY}px;
        width: 28px;
        height: 28px;
        background: ${color};
        border: 3px solid white;
        border-radius: 50%;
        box-shadow: 0 2px 10px rgba(0,0,0,0.4);
        z-index: 999999;
        cursor: pointer;
        pointer-events: auto;
        transform: translate(-50%, -50%);
        transition: transform 0.15s ease;
      `;

      marker.addEventListener('mouseenter', () => {
        marker.style.transform = 'translate(-50%, -50%) scale(1.3)';
      });
      marker.addEventListener('mouseleave', () => {
        marker.style.transform = 'translate(-50%, -50%) scale(1)';
      });

      marker.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        showMarkerPopup(item, clickX, clickY);
      });

      const label = document.createElement('div');
      label.style.cssText = `
        position: absolute;
        left: ${clickX + 18}px;
        top: ${clickY - 10}px;
        background: ${color};
        color: white;
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 4px;
        white-space: nowrap;
        pointer-events: none;
        z-index: 999998;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        box-shadow: 0 1px 4px rgba(0,0,0,0.3);
      `;
      label.textContent = item.title ? (item.title.length > 25 ? item.title.substring(0, 25) + '...' : item.title) : 'Bug';

      container.appendChild(marker);
      container.appendChild(label);
    });

    log('Rendered', markersToRender.length, 'markers (', feedbackMarkers.length, 'total)');
  }

  function removeMarkersOverlay() {
    const existingOverlay = document.getElementById('bughive-markers-overlay');
    if (existingOverlay) {
      existingOverlay.remove();
    }
    markersOverlay = null;

    const popups = document.querySelectorAll('.bughive-marker-popup');
    popups.forEach(p => p.remove());
  }

  function showMarkerPopup(item, clickX, clickY) {
    const existingPopups = document.querySelectorAll('.bughive-marker-popup');
    existingPopups.forEach(p => p.remove());

    const scrollX = window.scrollX || window.pageXOffset;
    const scrollY = window.scrollY || window.pageYOffset;

    let popupX = clickX + 24;
    let popupY = clickY;

    const popupWidth = 320;
    const popupHeight = 320;

    if (popupX + popupWidth > scrollX + window.innerWidth) {
      popupX = clickX - popupWidth - 8;
    }
    if (popupY + popupHeight > scrollY + window.innerHeight) {
      popupY = scrollY + window.innerHeight - popupHeight - 10;
    }
    if (popupX < scrollX + 10) popupX = scrollX + 10;
    if (popupY < scrollY + 10) popupY = scrollY + 10;

    const popup = document.createElement('div');
    popup.className = 'bughive-marker-popup';
    popup.setAttribute('data-feedback-id', item.id);
    popup.style.cssText = `
      position: absolute;
      left: ${popupX}px;
      top: ${popupY}px;
      background: #1f1f3a;
      border: 1px solid #2a2a4a;
      border-radius: 10px;
      padding: 16px;
      min-width: 280px;
      max-width: 320px;
      box-shadow: 0 8px 24px rgba(0,0,0,0.5);
      z-index: 1000000;
      pointer-events: auto;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      animation: bughiveFadeIn 0.15s ease;
    `;

    const typeColors = {
      bug: '#e94560',
      feedback: '#00d9a5',
      question: '#6495ed'
    };

    const statusColors = {
      open: '#e94560',
      in_progress: '#f59e0b',
      completed: '#10b981',
      closed: '#6b7280'
    };

    const currentStatus = item.status || 'open';
    const typeLabel = (item.type || 'bug').charAt(0).toUpperCase() + (item.type || 'bug').slice(1);
    const statusLabel = currentStatus.replace('_', ' ');

    popup.innerHTML = `
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px;">
        <span style="width: 10px; height: 10px; border-radius: 50%; background: ${typeColors[item.type] || '#e94560'}; flex-shrink: 0;"></span>
        <span style="font-size: 12px; text-transform: uppercase; color: ${typeColors[item.type] || '#e94560'}; font-weight: 600; letter-spacing: 0.5px;">${typeLabel}</span>
        <span style="margin-left: auto; font-size: 11px; color: ${statusColors[currentStatus] || '#e94560'}; background: ${statusColors[currentStatus] || '#e94560'}22; padding: 2px 8px; border-radius: 4px; text-transform: capitalize;">${statusLabel}</span>
      </div>
      <div style="font-weight: 600; font-size: 15px; color: #fff; margin-bottom: 8px; line-height: 1.3;">${escapeHtml(item.title || 'Untitled')}</div>
      ${item.description ? `<div style="font-size: 13px; color: #a0a0b8; margin-bottom: 12px; line-height: 1.5; word-break: break-word;">${escapeHtml(item.description)}</div>` : ''}
      <div style="display: flex; align-items: center; justify-content: space-between; font-size: 11px; color: #6b6b7b; margin-bottom: 12px;">
        <span>By ${escapeHtml(item.authorName || 'Unknown')}</span>
        <span>${item.createdAt ? new Date(item.createdAt).toLocaleDateString() : ''}</span>
      </div>
      <div style="border-top: 1px solid #2a2a4a; padding-top: 12px;">
        <div style="font-size: 11px; color: #a0a0b8; margin-bottom: 6px; font-weight: 500; text-transform: uppercase; letter-spacing: 0.5px;">Update Status</div>
        <div style="display: flex; gap: 8px; align-items: center;">
          <select class="bughive-status-select" data-id="${item.id}" style="flex: 1; padding: 8px 10px; border: 1px solid #2a2a4a; border-radius: 6px; background: #0f0f1a; color: #fff; font-size: 13px; outline: none; cursor: pointer;">
            <option value="open" ${currentStatus === 'open' ? 'selected' : ''}>Open</option>
            <option value="in_progress" ${currentStatus === 'in_progress' ? 'selected' : ''}>In Progress</option>
            <option value="completed" ${currentStatus === 'completed' ? 'selected' : ''}>Completed</option>
            <option value="closed" ${currentStatus === 'closed' ? 'selected' : ''}>Closed</option>
          </select>
          <button class="bughive-status-update-btn" data-id="${item.id}" style="padding: 8px 14px; border: none; border-radius: 6px; background: #e94560; color: #fff; font-size: 12px; font-weight: 600; cursor: pointer; white-space: nowrap; transition: opacity 0.15s;">Update</button>
        </div>
      </div>
      <button class="bughive-popup-close" style="
        position: absolute;
        top: 8px;
        right: 8px;
        background: none;
        border: none;
        color: #6b6b7b;
        cursor: pointer;
        font-size: 16px;
        padding: 2px 6px;
        border-radius: 4px;
        line-height: 1;
      ">&times;</button>
    `;

    document.body.appendChild(popup);

    popup.querySelector('.bughive-popup-close').addEventListener('click', (e) => {
      e.stopPropagation();
      popup.remove();
    });

    popup.querySelector('.bughive-status-update-btn').addEventListener('click', async (e) => {
      e.stopPropagation();
      const select = popup.querySelector('.bughive-status-select');
      const newStatus = select.value;
      const feedbackId = item.id;
      const btn = e.target;

      btn.textContent = '...';
      btn.disabled = true;
      btn.style.opacity = '0.5';

      await updateMarkerStatus(feedbackId, newStatus, popup);
    });

    popup.querySelector('.bughive-status-select').addEventListener('click', (e) => {
      e.stopPropagation();
    });

    function closeOnOutside(e) {
      if (!popup.contains(e.target) && !e.target.closest('.bughive-marker')) {
        popup.remove();
        document.removeEventListener('click', closeOnOutside, true);
      }
    }
    setTimeout(() => {
      document.addEventListener('click', closeOnOutside, true);
    }, 50);
  }

  function escapeHtml(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  async function updateMarkerStatus(feedbackId, newStatus, popup) {
    try {
      const token = await getToken();
      if (!token) {
        showError('Please login first');
        return;
      }

      const response = await fetch(`${API_BASE}/feedback/${feedbackId}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ status: newStatus })
      });

      if (!response.ok) {
        let errData = {};
        try {
          const text = await response.text();
          errData = text ? JSON.parse(text) : {};
        } catch {}
        throw new Error(errData.error || 'Failed to update status');
      }

      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      log('Status updated:', feedbackId, '->', newStatus);

      const statusColors = {
        open: '#e94560',
        in_progress: '#f59e0b',
        completed: '#10b981',
        closed: '#6b7280'
      };

      const statusBadge = popup.querySelector('span[style*="margin-left: auto"]');
      if (statusBadge) {
        const statusLabel = newStatus.replace('_', ' ');
        statusBadge.textContent = statusLabel;
        statusBadge.style.color = statusColors[newStatus] || '#e94560';
        statusBadge.style.background = (statusColors[newStatus] || '#e94560') + '22';
      }

      const idx = feedbackMarkers.findIndex(m => m.id === feedbackId);
      if (idx !== -1) {
        feedbackMarkers[idx].status = newStatus;
      }

      const btn = popup.querySelector('.bughive-status-update-btn');
      if (btn) {
        btn.textContent = 'Updated';
        btn.style.background = '#10b981';
        btn.disabled = false;
        btn.style.opacity = '1';
      }

      showSuccess('Status updated to ' + newStatus.replace('_', ' '));

      setTimeout(() => {
        popup.remove();
        renderMarkers();
      }, 800);

    } catch (err) {
      log('updateMarkerStatus error:', err.message);
      showError('Failed to update status: ' + err.message);

      const btn = popup.querySelector('.bughive-status-update-btn');
      if (btn) {
        btn.textContent = 'Update';
        btn.disabled = false;
        btn.style.opacity = '1';
      }
    }
  }

  function startDrawing(e) {
    if (!feedbackMode) return;
    if (userRole !== 'tester' && userRole !== 'admin') return;
    if (e.target.closest('#bughive-modal-overlay')) return;
    if (e.target.closest('.bughive-marker-popup')) return;
    if (e.target.closest('.bughive-marker')) return;

    isDrawing = true;
    startX = e.clientX;
    startY = e.clientY;
    currentRect = null;

    document.addEventListener('mousemove', draw);
    document.addEventListener('mouseup', stopDrawing);
  }

  function draw(e) {
    if (!isDrawing) return;

    const dx = Math.abs(e.clientX - startX);
    const dy = Math.abs(e.clientY - startY);

    if (!currentRect && (dx > 4 || dy > 4)) {
      currentRect = document.createElement('div');
      currentRect.id = 'bughive-draw-rect';
      currentRect.style.cssText = `
        position: fixed;
        border: 3px solid #e94560;
        background: rgba(233, 69, 96, 0.15);
        pointer-events: none;
        z-index: 999999;
        left: ${startX}px;
        top: ${startY}px;
        width: 0;
        height: 0;
        border-radius: 4px;
      `;
      document.body.appendChild(currentRect);
    }

    if (currentRect) {
      const left = Math.min(startX, e.clientX);
      const top = Math.min(startY, e.clientY);
      currentRect.style.left = left + 'px';
      currentRect.style.top = top + 'px';
      currentRect.style.width = dx + 'px';
      currentRect.style.height = dy + 'px';
    }
  }

  function stopDrawing(e) {
    document.removeEventListener('mousemove', draw);
    document.removeEventListener('mouseup', stopDrawing);

    if (!isDrawing) return;
    isDrawing = false;

    if (currentRect) {
      const rect = currentRect.getBoundingClientRect();
      currentRect.remove();
      currentRect = null;

      if (rect.width >= 10 || rect.height >= 10) {
        const pageX = rect.left + window.scrollX;
        const pageY = rect.top + window.scrollY;
        showCaptureModal(pageX, pageY, {
          left: rect.left,
          top: rect.top,
          width: rect.width,
          height: rect.height
        }, null);
      } else {
        showCaptureModal(e.pageX, e.pageY, null, null);
      }
    } else {
      showCaptureModal(e.pageX, e.pageY, null, null);
    }
  }

  function showCaptureModal(pageX, pageY, screenRect, selectedText) {
    const existingOverlay = document.getElementById('bughive-modal-overlay');
    if (existingOverlay) existingOverlay.remove();

    const overlay = document.createElement('div');
    overlay.id = 'bughive-modal-overlay';
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      background: rgba(0, 0, 0, 0.7);
      display: flex;
      align-items: center;
      justify-content: center;
      z-index: 1000000;
    `;

    const modal = document.createElement('div');
    modal.style.cssText = `
      background: #1f1f3a;
      border: 1px solid #2a2a4a;
      border-radius: 12px;
      width: 420px;
      max-width: 90vw;
      box-shadow: 0 8px 32px rgba(0,0,0,0.5);
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      animation: bughiveFadeIn 0.2s ease;
    `;

    let defaultTitle = selectedText ? selectedText.substring(0, 100) : '';
    let defaultDescription = selectedText || '';

    modal.innerHTML = `
      <div style="padding: 16px 20px; border-bottom: 1px solid #2a2a4a; display: flex; justify-content: space-between; align-items: center;">
        <h3 style="margin: 0; font-size: 16px; font-weight: 600; color: #fff;">Capture Bug Report</h3>
        <button id="bughive-close-btn" style="background: none; border: none; color: #a0a0b8; cursor: pointer; padding: 4px 8px; font-size: 18px; border-radius: 4px;">&times;</button>
      </div>
      <div style="padding: 20px;">
        <div style="margin-bottom: 16px;">
          <label style="display: block; font-size: 12px; color: #a0a0b8; margin-bottom: 6px; font-weight: 500;">Issue Type</label>
          <div style="display: flex; gap: 8px;">
            <button class="bughive-type-btn active" data-type="bug" style="flex: 1; padding: 8px; border: 1px solid #e94560; border-radius: 6px; background: #e94560; color: #fff; font-size: 12px; font-weight: 500; cursor: pointer;">Bug</button>
            <button class="bughive-type-btn" data-type="feedback" style="flex: 1; padding: 8px; border: 1px solid #2a2a4a; border-radius: 6px; background: transparent; color: #a0a0b8; font-size: 12px; font-weight: 500; cursor: pointer;">Feedback</button>
            <button class="bughive-type-btn" data-type="question" style="flex: 1; padding: 8px; border: 1px solid #2a2a4a; border-radius: 6px; background: transparent; color: #a0a0b8; font-size: 12px; font-weight: 500; cursor: pointer;">Question</button>
          </div>
        </div>
        <div style="margin-bottom: 16px;">
          <label style="display: block; font-size: 12px; color: #a0a0b8; margin-bottom: 6px; font-weight: 500;">Title</label>
          <input id="bughive-title" type="text" placeholder="Brief description of the issue" value="${escapeAttr(defaultTitle)}" style="width: 100%; padding: 10px 12px; border: 1px solid #2a2a4a; border-radius: 6px; background: #0f0f1a; color: #fff; font-size: 14px; box-sizing: border-box; outline: none;">
        </div>
        <div style="margin-bottom: 16px;">
          <label style="display: block; font-size: 12px; color: #a0a0b8; margin-bottom: 6px; font-weight: 500;">Description (optional)</label>
          <textarea id="bughive-description" placeholder="Detailed description..." style="width: 100%; min-height: 80px; padding: 10px 12px; border: 1px solid #2a2a4a; border-radius: 6px; background: #0f0f1a; color: #fff; font-size: 14px; box-sizing: border-box; resize: vertical; outline: none;">${escapeHtml(defaultDescription)}</textarea>
        </div>
        <div style="font-size: 11px; color: #6b6b7b; margin-bottom: 16px;">
          Position: (${Math.round(pageX)}, ${Math.round(pageY)})
        </div>
        <div style="display: flex; gap: 10px;">
          <button id="bughive-cancel-btn" style="flex: 1; padding: 10px 20px; border-radius: 6px; font-weight: 600; cursor: pointer; background: transparent; color: #a0a0b8; border: 1px solid #2a2a4a;">Cancel</button>
          <button id="bughive-submit-btn" style="flex: 1; padding: 10px 20px; border-radius: 6px; font-weight: 600; cursor: pointer; background: #e94560; color: #fff; border: none;">Capture</button>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    let selectedType = 'bug';

    modal.querySelectorAll('.bughive-type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('.bughive-type-btn').forEach(b => {
          b.style.background = 'transparent';
          b.style.color = '#a0a0b8';
          b.style.borderColor = '#2a2a4a';
        });
        btn.style.background = '#e94560';
        btn.style.color = '#fff';
        btn.style.borderColor = '#e94560';
        selectedType = btn.dataset.type;
      });
    });

    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) closeModal();
    });

    document.getElementById('bughive-close-btn').addEventListener('click', closeModal);
    document.getElementById('bughive-cancel-btn').addEventListener('click', closeModal);
    document.getElementById('bughive-submit-btn').addEventListener('click', () => {
      const title = document.getElementById('bughive-title').value.trim();
      const description = document.getElementById('bughive-description').value.trim();

      if (!title) {
        document.getElementById('bughive-title').style.borderColor = '#e94560';
        document.getElementById('bughive-title').focus();
        return;
      }

      document.getElementById('bughive-submit-btn').textContent = 'Capturing...';
      document.getElementById('bughive-submit-btn').disabled = true;
      document.getElementById('bughive-submit-btn').style.opacity = '0.6';

      submitFeedback(pageX, pageY, selectedType, title, description, screenRect);
    });

    document.getElementById('bughive-title').focus();
  }

  function escapeAttr(str) {
    if (!str) return '';
    return str.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  function closeModal() {
    const overlay = document.getElementById('bughive-modal-overlay');
    if (overlay) overlay.remove();
    const drawRect = document.getElementById('bughive-draw-rect');
    if (drawRect) drawRect.remove();
    if (currentRect) {
      currentRect.remove();
      currentRect = null;
    }
  }

  async function submitFeedback(pageX, pageY, type, title, description, screenRect) {
    try {
      const projectId = await new Promise(resolve => {
        chrome.storage.local.get(['selectedProject'], r => {
          resolve(r.selectedProject || '');
        });
      });

      if (!projectId) {
        showError('No project selected. Please select a project in the extension popup.');
        return;
      }

      const token = await getToken();
      if (!token) {
        showError('Please login first');
        return;
      }

      let screenshotPath = null;

      try {
        const response = await chrome.runtime.sendMessage({ type: 'CAPTURE_SCREENSHOT' });
        if (response && response.dataUrl) {
          if (screenRect) {
            screenshotPath = await processScreenshotWithMarker(response.dataUrl, screenRect);
          } else {
            screenshotPath = await uploadScreenshot(response.dataUrl);
          }
        }
      } catch (screenshotErr) {
        log('Screenshot failed (non-critical):', screenshotErr.message);
      }

      const feedbackData = {
        projectId: projectId,
        title: title,
        description: description,
        type: type,
        clickX: pageX,
        clickY: pageY,
        pageUrl: window.location.href.split('?')[0],
        screenshotPath: screenshotPath,
        browserInfo: navigator.userAgent,
        deviceInfo: `${window.screen.width}x${window.screen.height}`
      };

      const result = await fetch(`${API_BASE}/feedback`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(feedbackData)
      });

      if (!result.ok) {
        const errData = await result.json().catch(() => ({}));
        throw new Error(errData.error || 'Failed to create feedback');
      }

      closeModal();
      showSuccess('Bug report captured!');

      await loadExistingMarkers();

    } catch (err) {
      log('submitFeedback error:', err.message);
      showError('Failed: ' + err.message);

      const submitBtn = document.getElementById('bughive-submit-btn');
      if (submitBtn) {
        submitBtn.textContent = 'Capture';
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
      }
    }
  }

  async function processScreenshotWithMarker(dataUrl, rect) {
    return new Promise((resolve, reject) => {
      try {
        const img = new Image();
        img.onload = async () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');

          ctx.drawImage(img, 0, 0);

          const scaleX = img.width / window.innerWidth;
          const scaleY = img.height / window.innerHeight;

          const markerLeft = rect.left * scaleX;
          const markerTop = rect.top * scaleY;
          const markerWidth = rect.width * scaleX;
          const markerHeight = rect.height * scaleY;

          ctx.strokeStyle = '#e94560';
          ctx.lineWidth = 4 * scaleX;
          ctx.fillStyle = 'rgba(233, 69, 96, 0.25)';
          ctx.fillRect(markerLeft, markerTop, markerWidth, markerHeight);
          ctx.strokeRect(markerLeft, markerTop, markerWidth, markerHeight);

          const outputCanvas = document.createElement('canvas');
          outputCanvas.width = markerWidth + 40 * scaleX;
          outputCanvas.height = markerHeight + 40 * scaleY;
          const outputCtx = outputCanvas.getContext('2d');

          outputCtx.drawImage(
            canvas,
            Math.max(0, markerLeft - 20 * scaleX),
            Math.max(0, markerTop - 20 * scaleY),
            outputCanvas.width,
            outputCanvas.height,
            0, 0,
            outputCanvas.width,
            outputCanvas.height
          );

          const blob = await new Promise(r => outputCanvas.toBlob(r, 'image/png'));
          if (!blob) { resolve(null); return; }

          const reader = new FileReader();
          reader.onloadend = async () => {
            const base64 = reader.result;

            const token = await getToken();
            const uploadResponse = await fetch(`${API_BASE}/upload/screenshot`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${token}`
              },
              body: JSON.stringify({ image: base64, filename: 'screenshot.png' })
            });

            if (!uploadResponse.ok) { resolve(null); return; }
            const text = await uploadResponse.text();
            const uploadData = text ? JSON.parse(text) : null;
            resolve(uploadData?.path || null);
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(blob);
        };
        img.onerror = () => resolve(null);
        img.src = dataUrl;
      } catch (err) {
        log('processScreenshot error:', err.message);
        resolve(null);
      }
    });
  }

  async function uploadScreenshot(dataUrl) {
    try {
      const token = await getToken();
      const uploadResponse = await fetch(`${API_BASE}/upload/screenshot`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ image: dataUrl, filename: 'screenshot.png' })
      });

      if (!uploadResponse.ok) return null;
      const text = await uploadResponse.text();
      const uploadData = text ? JSON.parse(text) : null;
      return uploadData?.path || null;
    } catch (err) {
      log('uploadScreenshot error:', err.message);
      return null;
    }
  }

  function showSuccess(msg) {
    showToast(msg, '#00d9a5');
  }

  function showToast(msg, bg) {
    const toast = document.createElement('div');
    toast.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: ${bg || '#00d9a5'};
      color: #0f0f1a;
      padding: 14px 22px;
      border-radius: 8px;
      font-weight: 600;
      z-index: 1000001;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      box-shadow: 0 4px 16px rgba(0,0,0,0.3);
      animation: bughiveFadeIn 0.2s ease;
    `;
    toast.textContent = msg;
    document.body.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s';
      setTimeout(() => toast.remove(), 300);
    }, 3000);
  }

  function showError(msg) {
    showToast(msg, '#ff4757');
  }

  const style = document.createElement('style');
  style.textContent = `
    @keyframes bughiveFadeIn {
      from { opacity: 0; transform: translateY(8px); }
      to { opacity: 1; transform: translateY(0); }
    }
    #bughive-modal-overlay input:focus,
    #bughive-modal-overlay textarea:focus {
      border-color: #e94560 !important;
    }
  `;
  document.head.appendChild(style);

  document.addEventListener('mousedown', startDrawing);

  init();
})();
