import React, { useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { HomePage } from './pages/HomePage';
import { LoginPage } from './pages/LoginPage';
import { PanelPage } from './pages/PanelPage';
import { StudioPage } from './pages/StudioPage';
import { MiniAppsPage } from './pages/MiniAppsPage';
import { PlansPage } from './pages/PlansPage';
import { AdminPage } from './pages/AdminPage';

const GLASS_SELECTOR =
  '.apple-card, .soar-card, .glass-surface, .glass-node-btn, .pay-gateway-card, .module-drag-card';

export const App: React.FC = () => {
  // 60fps pointer-tracked specular light reflection across all Liquid Glass surfaces
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (!window.matchMedia('(hover: hover)').matches) return;

    let raf = 0;
    const onMove = (e: PointerEvent) => {
      const target = (e.target as HTMLElement | null)?.closest(GLASS_SELECTOR) as HTMLElement | null;
      if (!target) return;
      const clientX = e.clientX;
      const clientY = e.clientY;
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const rect = target.getBoundingClientRect();
        target.style.setProperty('--mx', `${Math.round(clientX - rect.left)}px`);
        target.style.setProperty('--my', `${Math.round(clientY - rect.top)}px`);
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/panel" element={<PanelPage />} />
              <Route path="/studio/:botId" element={<StudioPage />} />
              <Route path="/miniapps" element={<MiniAppsPage />} />
              <Route path="/plans" element={<PlansPage />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
};
