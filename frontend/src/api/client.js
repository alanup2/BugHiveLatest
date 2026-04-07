const rawApiBase = import.meta.env.VITE_API_URL || '/api';
const API_BASE = rawApiBase.startsWith('http')
  ? rawApiBase.replace(/\/+$|$/, '')
  : `/${rawApiBase.replace(/^\/+|\/+$/g, '')}`;

function buildUrl(endpoint) {
  const normalizedEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${API_BASE}${normalizedEndpoint}`;
}

async function request(endpoint, options = {}) {
  const token = localStorage.getItem('bughive_token');
  
  const config = {
    ...options,
    headers: {
      ...options.headers,
      Accept: 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(options.body && !(options.body instanceof FormData) && { 'Content-Type': 'application/json' })
    }
  };

  const response = await fetch(buildUrl(endpoint), config);
  
  const text = await response.text();
  let data = null;

  if (text) {
    try {
      data = JSON.parse(text);
    } catch (error) {
      data = { message: text };
    }
  }

  if (response.status === 401) {
    localStorage.removeItem('bughive_token');
    localStorage.removeItem('bughive_user');
    window.location.href = '/login';
    throw new Error('Session expired');
  }

  if (!response.ok) {
    let message = response.statusText || `Request failed (${response.status})`;

    if (data) {
      if (typeof data.error === 'string') {
        message = data.error;
      } else if (typeof data.error === 'object' && data.error !== null) {
        message = data.error.message || JSON.stringify(data.error);
      } else if (typeof data.message === 'string') {
        message = data.message;
      } else if (typeof data.message === 'object' && data.message !== null) {
        message = JSON.stringify(data.message);
      }
    }

    throw new Error(message);
  }

  return data;
}

export const auth = {
  login: (email, password) => 
    request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),
  
  logout: () => 
    request('/auth/logout', { method: 'POST' }),
  
  me: () => 
    request('/auth/me')
};

export const users = {
  list: () => 
    request('/users'),
  
  create: (data) => 
    request('/users', { method: 'POST', body: JSON.stringify(data) }),
  
  update: (id, data) => 
    request(`/users/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  
  delete: (id) => 
    request(`/users/${id}`, { method: 'DELETE' })
};

export const projects = {
  list: () => 
    request('/projects'),
  
  create: (data) => 
    request('/projects', { method: 'POST', body: JSON.stringify(data) }),
  
  update: (id, data) => 
    request(`/projects/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  
  delete: (id) => 
    request(`/projects/${id}`, { method: 'DELETE' })
};

export const feedback = {
  list: (params = {}) => {
    const query = new URLSearchParams(params).toString();
    return request(`/feedback${query ? `?${query}` : ''}`);
  },
  
  stats: () => 
    request('/feedback/stats'),
  
  get: (id) => 
    request(`/feedback/${id}`),
  
  create: (data) => 
    request('/feedback', { method: 'POST', body: JSON.stringify(data) }),
  
  update: (id, data) => 
    request(`/feedback/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  
  delete: (id) => 
    request(`/feedback/${id}`, { method: 'DELETE' }),
  
  getComments: (id) => 
    request(`/feedback/${id}/comments`),
  
  addComment: (id, content) => 
    request(`/feedback/${id}/comments`, { method: 'POST', body: JSON.stringify({ content }) })
};

export const upload = {
  screenshot: (file) => {
    const formData = new FormData();
    formData.append('screenshot', file);
    return request('/upload/screenshot', { method: 'POST', body: formData });
  }
};
