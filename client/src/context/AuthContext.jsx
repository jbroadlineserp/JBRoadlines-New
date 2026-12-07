import { createContext, useContext, useEffect, useReducer, useCallback } from 'react';
import { authAPI } from '@api';
import toast from 'react-hot-toast';

// ── Constants ───────────────────────────────────────────────────────────────
const TOKEN_KEY = 'jb_token';
const REMEMBER_KEY = 'jb_remember';

const AuthContext = createContext(null);

// ── Initial State ───────────────────────────────────────────────────────────
const initialState = {
  user: null,
  token: localStorage.getItem(TOKEN_KEY),
  isLoading: true,
  isAuthenticated: false,
};

// ── Reducer ─────────────────────────────────────────────────────────────────
const authReducer = (state, action) => {
  switch (action.type) {
    case 'AUTH_LOADING':
      return { ...state, isLoading: action.payload };
    case 'AUTH_SUCCESS':
      return {
        ...state,
        user: action.payload.user,
        token: action.payload.token,
        isAuthenticated: true,
        isLoading: false,
      };
    case 'AUTH_FAILURE':
      return { ...state, user: null, token: null, isAuthenticated: false, isLoading: false };
    case 'UPDATE_USER':
      return { ...state, user: { ...state.user, ...action.payload } };
    case 'LOGOUT':
      return { ...state, user: null, token: null, isAuthenticated: false, isLoading: false };
    default:
      return state;
  }
};

// ── Provider ────────────────────────────────────────────────────────────────
export const AuthProvider = ({ children }) => {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // ── checkAuth: validate token with server on mount ────────────────────────
  const checkAuth = useCallback(async () => {
    const token = localStorage.getItem(TOKEN_KEY);
    if (!token) {
      dispatch({ type: 'AUTH_FAILURE' });
      return false;
    }
    try {
      const { data } = await authAPI.getMe();
      dispatch({ type: 'AUTH_SUCCESS', payload: { user: data.data, token } });
      return true;
    } catch (err) {
      const status = err.response?.status;
      if (status === 401 || status === 403) {
        localStorage.removeItem(TOKEN_KEY);
        dispatch({ type: 'AUTH_FAILURE' });
      } else {
        dispatch({ type: 'AUTH_LOADING', payload: false });
      }
      return false;
    }
  }, []);

  // ── Bootstrap on mount ────────────────────────────────────────────────────
  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // ── login(email, password, rememberMe?) ───────────────────────────────────
  const login = useCallback(async (credentials) => {
    const { data } = await authAPI.login(credentials);
    const { token, user } = data;

    // Persist token. If "remember me", use localStorage; else sessionStorage.
    if (credentials.rememberMe) {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.setItem(REMEMBER_KEY, 'true');
    } else {
      localStorage.setItem(TOKEN_KEY, token);
      localStorage.removeItem(REMEMBER_KEY);
    }

    dispatch({ type: 'AUTH_SUCCESS', payload: { user, token } });
    toast.success(`Welcome back, ${user.name}!`);
    return data;
  }, []);

  // ── register(name, email, password, phone, role) ──────────────────────────
  const register = useCallback(async (credentials) => {
    const { data } = await authAPI.register(credentials);
    const { token, user } = data;

    localStorage.setItem(TOKEN_KEY, token);
    dispatch({ type: 'AUTH_SUCCESS', payload: { user, token } });
    toast.success(`Account created! Welcome, ${user.name}!`);
    return data;
  }, []);

  // ── logout() ─────────────────────────────────────────────────────────────
  const logout = useCallback(async () => {
    try {
      await authAPI.logout();
    } catch {
      // Server may be unreachable — still clear local state
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(REMEMBER_KEY);
      dispatch({ type: 'LOGOUT' });
      toast.success('Logged out successfully.');
    }
  }, []);

  // ── updateUser(userData) ─────────────────────────────────────────────────
  const updateUser = useCallback((userData) => {
    dispatch({ type: 'UPDATE_USER', payload: userData });
  }, []);

  // ── Context value ────────────────────────────────────────────────────────
  const value = {
    user: state.user,
    token: state.token,
    isLoading: state.isLoading,
    isAuthenticated: state.isAuthenticated,
    login,
    register,
    logout,
    checkAuth,
    updateUser,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};

// ── Hook ────────────────────────────────────────────────────────────────────
export const useAuthContext = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuthContext must be used within AuthProvider');
  return ctx;
};

export default AuthContext;
