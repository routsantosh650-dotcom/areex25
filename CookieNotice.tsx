import React, { useEffect, useState } from 'react';

const KEY = 'areex_cookie_notice_v1';

/** Small cookie / local-storage notice. Remembers the choice in this browser only. */
export const CookieNotice: React.FC = () => {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (!window.localStorage.getItem(KEY)) setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  const close = () => {
    try {
      window.localStorage.setItem(KEY, '1');
    } catch {
      /* private mode: just hide it */
    }
    setVisible(false);
  };

  if (!visible) return null;

  return (
    <div
      role="dialog"
      aria-label="Cookie notice"
      className="fixed inset-x-3 bottom-3 z-[90] mx-auto max-w-xl rounded-xl border border-white/10 bg-[#0d1424]/95 p-4 text-xs text-slate-300 shadow-2xl backdrop-blur sm:bottom-5"
    >
      <p className="leading-relaxed">
        Areex Cloud uses only essential cookies and local storage to keep you signed in and to remember
        your currency and cart. We do not sell your data or use advertising cookies. Read our{' '}
        <a href="/privacy" className="text-cyan-400 underline underline-offset-2 hover:text-cyan-300">
          Privacy Policy
        </a>
        .
      </p>
      <div className="mt-3 flex justify-end">
        <button
          type="button"
          onClick={close}
          className="rounded-lg bg-cyan-600 px-4 py-1.5 font-semibold text-white transition-colors hover:bg-cyan-500"
        >
          Got it
        </button>
      </div>
    </div>
  );
};
