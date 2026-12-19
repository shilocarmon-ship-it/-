import React, { useState } from 'react';
import { HERO_IMAGE_URL } from '../types';
import { ArrowLeft, ChevronDown, Landmark, ShieldCheck, Smartphone, Users, X } from 'lucide-react';

interface SignInViewProps {
  onSignIn: () => Promise<void>;
  error: string | null;
}

export const SignInView: React.FC<SignInViewProps> = ({ onSignIn, error }) => {
  const [busy, setBusy] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);
  const [showMore, setShowMore] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await onSignIn();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex items-center justify-center p-4 sm:p-8" dir="rtl">
      <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Right side in RTL: Minimal clean sign-in panel */}
        <div className="lg:col-span-6 p-8 sm:p-12 flex flex-col justify-center">
          <div className="font-display text-base font-semibold text-teal-800 tracking-tight mb-8">
            תקציב הבית
          </div>

          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-slate-900 leading-tight mb-3 [text-wrap:balance]">
            התקציב של הילה ושילה
          </h1>
          <p className="text-sm sm:text-base text-slate-600 mb-8">
            ניהול הכנסות והוצאות משותף במקום אחד.
          </p>

          {error && (
            <div className="mb-4 px-4 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {error}
            </div>
          )}

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleClick}
              disabled={busy}
              className="w-full py-3.5 px-6 bg-teal-700 hover:bg-teal-800 disabled:bg-teal-400 text-white text-sm font-medium rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>{busy ? 'מתחבר...' : 'כניסה עם חשבון Google'}</span>
              {!busy && <ArrowLeft className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowMore(true)}
              className="w-full py-2.5 px-4 text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-50 rounded-lg transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>ראו עוד על האפליקציה</span>
              <ChevronDown className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Left side in RTL: Editorial household photo */}
        <div className="lg:col-span-6 relative min-h-[240px] lg:min-h-[440px] bg-slate-200">
          {!imgFailed ? (
            <img
              src={HERO_IMAGE_URL}
              alt="שולחן בוקר ביתי מואר"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-slate-200 via-teal-50 to-slate-300" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900/50 via-transparent to-transparent" />
        </div>
      </div>

      {/* Modal revealed only when clicking "ראו עוד על האפליקציה" */}
      {showMore && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowMore(false);
          }}
        >
          <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-lg overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
              <h2 className="font-display text-lg font-semibold text-slate-900">מה מחכה לכם באפליקציה</h2>
              <button
                type="button"
                onClick={() => setShowMore(false)}
                aria-label="סגירה"
                className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              <div className="flex items-start gap-3">
                <Users className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-slate-900">משתמשים נפרדים להילה ושילה</div>
                  <div className="text-sm text-slate-500 mt-0.5">
                    הזינו את ההכנסה החודשית של כל אחד, עקבו מי שילם על כל הוצאה, וקבלו חישוב התחשבנות יחסי או שווה.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Smartphone className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-slate-900">סנכרון אוטומטי מ-Apple Pay</div>
                  <div className="text-sm text-slate-500 mt-0.5">
                    חיבור מהיר לאוטומציה של קיצורי דרך באייפון — כל תשלום בארנק נכנס אוטומטית לטבלה עם קטגוריה מתאימה.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Landmark className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-slate-900">סנכרון וייבוא מבנק הפועלים</div>
                  <div className="text-sm text-slate-500 mt-0.5">
                    חיבור התראות חיוב מהעו״ש או העלאת קובץ תנועות (CSV) שמסנן רק חיובי חובה ומונע כפילויות — ללא צורך בסיסמת בנק.
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <ShieldCheck className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
                <div>
                  <div className="text-sm font-medium text-slate-900">פרטיות וגיבוי בענן</div>
                  <div className="text-sm text-slate-500 mt-0.5">
                    הגישה שמורה אך ורק לחשבונות Google שמוזמנים לתקציב המשותף.
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowMore(false)}
                className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer"
              >
                סגירה
              </button>
              <button
                type="button"
                onClick={async () => {
                  setShowMore(false);
                  await handleClick();
                }}
                className="px-5 py-2 text-sm font-medium text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                כניסה עם Google
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
