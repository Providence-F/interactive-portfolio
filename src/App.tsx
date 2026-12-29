import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CustomSelectionHandles } from './components/CustomSelectionHandles';
import { UnifiedStage } from './components/HomeView';
import { Preloader } from './components/Preloader';
import { blankPortfolioConfig, demoPortfolioConfig } from './config/portfolio';
import { useWeather } from './hooks/useWeather';
import { soundEngine } from './lib/sound';

export function App() {
  const [loading, setLoading] = useState(true);
  const [showPreloader, setShowPreloader] = useState(true);
  const [introDone, setIntroDone] = useState(false);
  const [introKey, setIntroKey] = useState(0);
  const [workOpen, setWorkOpen] = useState(false);
  const [justReturnedFromWork, setJustReturnedFromWork] = useState(false);
  const [templateMode, setTemplateMode] = useState<'demo' | 'blank'>('demo');
  const [toast, setToast] = useState<string | null>(null);

  const activeConfig = templateMode === 'demo' ? demoPortfolioConfig : blankPortfolioConfig;
  const weather = useWeather(activeConfig.weather);

  // Hold 14fps walking preloader while 3D scene & SVGs pre-warm underneath (`62661` minimum: 2s), then fade over 0.4s
  useEffect(() => {
    const t1 = window.setTimeout(() => setLoading(false), 1950);
    const t2 = window.setTimeout(() => setShowPreloader(false), 2400);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
    };
  }, [introKey]);

  // Global delegated `data-ruido="tap"` tactile click audio (`3hjpcqh_lfirk.js`)
  useEffect(() => {
    const onDelegatedClick = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest('[data-ruido="tap"]')) {
        soundEngine.playTap();
      }
    };
    document.addEventListener('click', onDelegatedClick, { passive: true });
    return () => {
      document.removeEventListener('click', onDelegatedClick);
    };
  }, []);

  const workHistoryPushedRef = useRef(false);
  const openWork = useCallback(() => {
    setJustReturnedFromWork(false);
    setWorkOpen(true);
    if (!workHistoryPushedRef.current) {
      workHistoryPushedRef.current = true;
      try {
        window.history.pushState({ workView: true }, '');
      } catch {
        // ignore
      }
    }
  }, []);

  const closeWork = useCallback((fromPopstate = false) => {
    setJustReturnedFromWork(true);
    setWorkOpen(false);
    if (!fromPopstate && workHistoryPushedRef.current) {
      workHistoryPushedRef.current = false;
      try {
        if ((window.history.state as { workView?: boolean } | null)?.workView) {
          window.history.back();
        }
      } catch {
        // ignore
      }
    } else if (fromPopstate) {
      workHistoryPushedRef.current = false;
    }
  }, []);

  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const wantWork = Boolean((e.state as { workView?: boolean } | null)?.workView);
      if (wantWork && !workOpen) {
        workHistoryPushedRef.current = true;
        setJustReturnedFromWork(false);
        setWorkOpen(true);
      } else if (!wantWork && workOpen) {
        closeWork(true);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && workOpen) {
        e.preventDefault();
        closeWork(false);
        return;
      }
      if (e.shiftKey && e.key.toLowerCase() === 't') {
        setTemplateMode((m) => {
          const next = m === 'demo' ? 'blank' : 'demo';
          setToast(next === 'blank' ? 'Blank Template Mode (Shift+T)' : '1:1 Demo Mode (Shift+T)');
          window.setTimeout(() => setToast(null), 1800);
          return next;
        });
      } else if (e.shiftKey && e.key.toLowerCase() === 'r') {
        setWorkOpen(false);
        setJustReturnedFromWork(false);
        setIntroDone(false);
        setLoading(true);
        setShowPreloader(true);
        setIntroKey((k) => k + 1);
      }
    };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
    };
  }, [workOpen, closeWork]);

  const handleIntroComplete = useCallback(() => setIntroDone(true), []);

  return (
    <div className="relative flex min-h-svh w-full flex-col bg-[#f9f9fb] text-[#171717]">
      <CustomSelectionHandles />

      {/* Always mounted underneath Preloader so shaders/SVGs/stickers pre-warm with zero pop-in! */}
      <UnifiedStage
        key={`stage-${introKey}`}
        config={activeConfig}
        introReady={!loading}
        introDone={introDone}
        workOpen={workOpen}
        justReturnedFromWork={justReturnedFromWork}
        onIntroComplete={handleIntroComplete}
        onOpenWork={openWork}
        onCloseWork={closeWork}
        weather={weather}
      />

      {showPreloader && <Preloader visible={loading} />}

      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 8 }}
            className="teki-cursor-pill pointer-events-none fixed bottom-6 left-1/2 z-[95] -translate-x-1/2 rounded-full px-4 py-2 text-[13px] font-medium text-white"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default App;
