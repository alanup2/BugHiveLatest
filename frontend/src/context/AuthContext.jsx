import { createContext, useContext, useState, useEffect } from 'react';
import { auth } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('bughive_token');
    const savedUser = localStorage.getItem('bughive_user');
    
    if (token && savedUser) {
      setUser(JSON.parse(savedUser));
      auth.me().then(data => {
        setUser(data.user);
        localStorage.setItem('bughive_user', JSON.stringify(data.user));
      }).catch(() => {
        localStorage.removeItem('bughive_token');
        localStorage.removeItem('bughive_user');
        setUser(null);
      }).finally(() => setLoading(false));
    } else {
      setLoading(false);
    }
  }, []);

  const login = async (email, password) => {
    const data = await auth.login(email, password);
    localStorage.setItem('bughive_token', data.token);
    localStorage.setItem('bughive_user', JSON.stringify(data.user));
    setUser(data.user);
    return data;
  };

  const logout = async () => {
    try {
      await auth.logout();
    } catch (e) {}
    localStorage.removeItem('bughive_token');
    localStorage.removeItem('bughive_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
}
