'use client';

import { useState } from 'react';
import { theme } from '@/lib/theme';
import { generateStrongPassword } from '@/lib/strongPassword';

// "🔑 הצעת סיסמה חזקה" - יוצר סיסמה אקראית (lib/strongPassword.ts), ממלא אותה
// בשדות דרך onGenerate, ומציג אותה עם כפתור העתקה כדי שאפשר יהיה לשמור אותה.
// הסיסמה נוצרת בדפדפן בלבד ולא נשלחת לשום מקום עד שהטופס עצמו נשלח.
export default function StrongPasswordSuggest({ onGenerate }: { onGenerate: (password: string) => void }) {
  const [password, setPassword] = useState('');
  const [copied, setCopied] = useState(false);

  function generate() {
    const pw = generateStrongPassword();
    setPassword(pw);
    setCopied(false);
    onGenerate(pw);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // אין הרשאה ללוח - הסיסמה מוצגת וניתנת לסימון ידני
    }
  }

  const linkButton: React.CSSProperties = {
    background: 'none', border: 'none', color: theme.gold, cursor: 'pointer', fontSize: 13, padding: 0, textAlign: 'right',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
      <button type="button" onClick={generate} style={linkButton}>
        🔑 {password ? 'סיסמה חזקה אחרת' : 'הצעת סיסמה חזקה'}
      </button>
      {password && (
        <div style={{ background: theme.panelInput, border: `1px solid ${theme.border}`, borderRadius: 8, padding: '0.6rem 0.75rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <code dir="ltr" style={{ fontSize: 16, letterSpacing: '0.04em', userSelect: 'all', overflowWrap: 'anywhere' }}>{password}</code>
            <button type="button" onClick={copy} style={{ ...linkButton, fontSize: 12 }}>
              {copied ? '✓ הועתק' : '📋 העתקה'}
            </button>
          </div>
          <span style={{ fontSize: 12, color: theme.textMuted, lineHeight: 1.5 }}>
            הסיסמה מולאה בשדות. כדאי לשמור אותה במקום בטוח, למשל במנהל הסיסמאות של הדפדפן, לפני שממשיכים.
          </span>
        </div>
      )}
    </div>
  );
}
