import React, { createContext, useContext, useState, useCallback, useMemo } from 'react';
import { ToastMessage } from '../types/database';
import { useAuth } from '../context/AuthContext';
import { useRolePreview } from '../context/RolePreviewContext';
import { useAdminActivity } from './adminActivity';
import { adminPage, itemForPath, sectionForPath } from './navigation';
import { canAccessAdminSection } from './roleAccess';

interface AdminContextType {
  // Navigation
  activeSection: string;
  /** The event a page shows, for the pages that open one at a time. */
  activeItem: string | null;
  setActiveSection: (section: string, item?: string) => void;
  activity: ReturnType<typeof useAdminActivity>;

  // Toast
  toasts: ToastMessage[];
  showToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const AdminContext = createContext<AdminContextType | undefined>(undefined);

export function useAdmin(): AdminContextType {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error('useAdmin must be used within AdminProvider');
  return ctx;
}

export function AdminProvider({ children }: { children: React.ReactNode }) {
  // Navigation
  const [activeSection, setActiveSectionState] = useState<string>(() => sectionForPath(window.location.pathname));
  const [activeItem, setActiveItem] = useState<string | null>(() => itemForPath(window.location.pathname));
  const { isAdmin, profile, session } = useAuth();
  const { isRolePreviewing } = useRolePreview();
  const onDashboard = activeSection === 'dashboard' || !canAccessAdminSection(profile?.role, activeSection);
  const activity = useAdminActivity(isAdmin && !isRolePreviewing && profile ? profile.id : null, onDashboard, session?.access_token);

  // Listen to browser back/forward navigation within admin
  React.useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      if (!path.toLowerCase().startsWith('/admin')) return;
      setActiveSectionState(sectionForPath(path));
      setActiveItem(itemForPath(path));
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const setActiveSection = useCallback((section: string, item?: string) => {
    setActiveSectionState(section);
    setActiveItem(item ?? null);
    const targetPath = item ? `${adminPage(section).path}/${item}` : adminPage(section).path;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({ section }, '', targetPath);
    }
  }, []);

  // Toasts
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const showToast = useCallback((message: string, type: ToastMessage['type'] = 'success') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts(prev => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts(prev => prev.filter(t => t.id !== id));
    }, 5000);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const value = useMemo(() => ({
    activeSection, activeItem, setActiveSection, activity,
    toasts, showToast, dismissToast,
  }), [activeSection, activeItem, setActiveSection, activity, toasts, showToast, dismissToast]);

  return (
    <AdminContext.Provider value={value}>
      {children}
    </AdminContext.Provider>
  );
}
