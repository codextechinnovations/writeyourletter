const API_URL = 'https://api.codextechinnovations.com/api';

// Helper function for making API calls
const apiCall = async (endpoint, options = {}) => {
  const token = localStorage.getItem('wyl_token');
  
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
      ...options.headers,
    },
  };

  const response = await fetch(`${API_URL}${endpoint}`, config);
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || 'Something went wrong');
  }

  return data;
};

// Auth Services
export const authService = {
  signup: (userData) => apiCall('/auth/signup', {
    method: 'POST',
    body: JSON.stringify(userData),
  }),

  login: (credentials) => apiCall('/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  }),

  getCurrentUser: () => apiCall('/auth/me'),

  updateProfile: (data) => apiCall('/auth/profile', {
    method: 'PUT',
    body: JSON.stringify(data),
  }),

  changePassword: (data) => apiCall('/auth/password', {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
};

// Letter Services
export const letterService = {
  getLetters: () => apiCall('/letters'),

  getLetter: (id) => apiCall(`/letters/${id}`),

  saveLetter: (letterData) => apiCall('/letters', {
    method: 'POST',
    body: JSON.stringify(letterData),
  }),

  updateLetter: (id, letterData) => apiCall(`/letters/${id}`, {
    method: 'PUT',
    body: JSON.stringify(letterData),
  }),

  deleteLetter: (id) => apiCall(`/letters/${id}`, {
    method: 'DELETE',
  }),

  deleteAllLetters: () => apiCall('/letters', {
    method: 'DELETE',
  }),
};

// AI Services
export const aiService = {
  generateLetter: (prompt, language, letterType) => apiCall('/ai/generate', {
    method: 'POST',
    body: JSON.stringify({ prompt, language, letterType }),
  }),

  generateAllLanguages: (prompt, letterType) => apiCall('/ai/generate-all', {
    method: 'POST',
    body: JSON.stringify({ prompt, letterType }),
  }),

  analyzeLetter: (letterText) => apiCall('/ai/analyze', {
    method: 'POST',
    body: JSON.stringify({ letterText }),
  }),

  generateReply: (analyzedLetter, language, replyType, customReplyType = '', useOriginalFormat = false) => apiCall('/ai/reply', {
    method: 'POST',
    body: JSON.stringify({ analyzedLetter, language, replyType, customReplyType, useOriginalFormat }),
  }),

  refineLetter: (existingLetter, changeRequest, language, letterType) => apiCall('/ai/refine', {
    method: 'POST',
    body: JSON.stringify({ existingLetter, changeRequest, language, letterType }),
  }),

  generateAllReplies: (analyzedLetter, replyType) => apiCall('/ai/reply-all', {
    method: 'POST',
    body: JSON.stringify({ analyzedLetter, replyType }),
  }),

  askDoubt: (letterText, question) => apiCall('/ai/ask', {
    method: 'POST',
    body: JSON.stringify({ letterText, question }),
  }),

  chat: (messages, letterContent) => apiCall('/ai/chat', {
    method: 'POST',
    body: JSON.stringify({ messages, letterContent }),
  }),

  getLanguages: () => apiCall('/ai/languages'),
};

// Token management
export const tokenManager = {
  setToken: (token) => {
    localStorage.setItem('wyl_token', token);
  },

  getToken: () => {
    return localStorage.getItem('wyl_token');
  },

  removeToken: () => {
    localStorage.removeItem('wyl_token');
  },

  setUser: (user) => {
    localStorage.setItem('wyl_user', JSON.stringify(user));
  },

  getUser: () => {
    const user = localStorage.getItem('wyl_user');
    return user ? JSON.parse(user) : null;
  },

  removeUser: () => {
    localStorage.removeItem('wyl_user');
  },

  clearAll: () => {
    localStorage.removeItem('wyl_token');
    localStorage.removeItem('wyl_user');
    localStorage.removeItem('wyl_current_user');
  },
};

export default {
  auth: authService,
  letters: letterService,
  ai: aiService,
  token: tokenManager,
};