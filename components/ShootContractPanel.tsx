'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { theme, inputStyle, goldButtonStyle, outlineButtonStyle } from '@/lib/theme';
import { CONTRACT_STATUS_LABEL, type ContractStatus } from '@/lib/contracts';
import ContractFileImport from '@/components/ContractFileImport';

// חוזה דיגיטלי לצילום ביומן (app/dashboard/calendar): רשימת החוזים שנשלחו
// לצילום הזה + "שליחת חוזה" - טיוטה מהתבנית עם פרטי הצילום כבר ממולאים,
// שאפשר לערוך לפני השליחה. מוצג מחוץ לטופס הצילום (יש לו שמירה משלו).

export interface ContractRow {
  id: string;
  shoot_id: string | null;
  client_name: string;
  client_email: string | null;
  title: string;
  status: ContractStatus;
  sent_at: string | null;
  viewed_at: string | null;
  signed_at: string | null;
  signer_name: string | null;
  created_at: string;
  url: string;
}

export function formatDateTimeIL(value: string | null): string {
  if (!value) return '';
  return new Date(value).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
}

export function ContractRowActions({ contract, onChanged }: { contract: ContractRow; onChanged: () => void }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(contract.url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage(contract.url);
    }
  }

  async function act(action: 'cancel' | 'resend') {
    setBusy(true);
    setMessage('');
    try {
      const res = await fetch(`/api/contracts/${contract.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) setMessage(data.error ?? 'הפעולה נכשלה');
      else if (action === 'resend') setMessage('המייל נשלח שוב ✓');
      onChanged();
    } catch {
      setMessage('אין חיבור - נסי שוב');
    } finally {
      setBusy(false);
    }
  }

  const small: React.CSSProperties = { ...outlineButtonStyle, padding: '0.25rem 0.6rem', fontSize: 12 };
  return (
    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', alignItems: 'center' }}>
      <a href={`${contract.url}?preview=1`} target="_blank" rel="noopener noreferrer" style={{ ...small, textDecoration: 'none' }}>
        {contract.status === 'signed' ? '📄 לעותק החתום' : '👁 צפייה'}
      </a>
      {contract.status === 'sent' && (
        <>
          <button type="button" onClick={copyLink} style={small}>
            {copied ? '✓ הועתק' : '🔗 העתקת קישור (לוואטסאפ)'}
          </button>
          {contract.client_email && (
            <button type="button" onClick={() => act('resend')} disabled={busy} style={small}>
              ✉️ שליחה שוב במייל
            </button>
          )}
          <button type="button" onClick={() => act('cancel')} disabled={busy} style={{ ...small, color: theme.errorText, borderColor: theme.errorText }}>
            ביטול
          </button>
        </>
      )}
      {message && <span style={{ fontSize: 12, color: theme.textMuted, overflowWrap: 'anywhere' }}>{message}</span>}
    </div>
  );
}

export default function ShootContractPanel({ shootId }: { shootId: string }) {
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  const [missingTable, setMissingTable] = useState('');
  const [draft, setDraft] = useState<{ title: string; body: string; clientEmail: string; usingDefaultTemplate: boolean } | null>(null);
  const [sendEmail, setSendEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/contracts?shootId=${encodeURIComponent(shootId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (data.missingTable) setMissingTable(data.message ?? '');
      setContracts(data.contracts ?? []);
    } catch {
      // שקט - הפאנל פשוט מציג רשימה ריקה
    }
  }, [shootId]);

  useEffect(() => {
    setDraft(null);
    setNotice('');
    setError('');
    load();
  }, [load]);

  async function openDraft() {
    setError('');
    setNotice('');
    setBusy(true);
    try {
      const res = await fetch(`/api/contracts/draft?shootId=${encodeURIComponent(shootId)}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'טעינת הטיוטה נכשלה');
        return;
      }
      setDraft({ title: data.title, body: data.body, clientEmail: data.clientEmail, usingDefaultTemplate: data.usingDefaultTemplate });
      setSendEmail(!!data.clientEmail);
    } catch {
      setError('אין חיבור - נסי שוב');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!draft) return;
    setError('');
    setBusy(true);
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shootId, title: draft.title, body: draft.body, sendEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'שליחת החוזה נכשלה');
        return;
      }
      setDraft(null);
      setNotice(
        sendEmail
          ? data.emailSent
            ? 'החוזה נשלח ללקוחה במייל ✓ אפשר גם להעתיק את הקישור ולשלוח בוואטסאפ.'
            : 'החוזה נוצר, אבל המייל לא נשלח - העתיקי את הקישור ושלחי בוואטסאפ.'
          : 'החוזה נוצר ✓ העתיקי את הקישור ושלחי ללקוחה.'
      );
      await load();
    } catch {
      setError('אין חיבור - נסי שוב');
    } finally {
      setBusy(false);
    }
  }

  const panel: React.CSSProperties = { background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 12, padding: '1rem 1.25rem' };

  return (
    <div style={panel}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
        <span style={{ fontWeight: 700 }}>📝 חוזה דיגיטלי</span>
        {!draft && !missingTable && (
          <button type="button" onClick={openDraft} disabled={busy} style={{ ...outlineButtonStyle, padding: '0.35rem 0.8rem', fontSize: 13 }}>
            {contracts.some((c) => c.status !== 'cancelled') ? 'שליחת חוזה נוסף' : 'שליחת חוזה לחתימה'}
          </button>
        )}
      </div>

      {missingTable && <p style={{ color: theme.warningText, fontSize: 13, margin: '0.5rem 0 0' }}>{missingTable}</p>}

      {contracts.length > 0 && (
        <ul style={{ listStyle: 'none', padding: 0, margin: '0.75rem 0 0', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {contracts.map((c) => (
            <li key={c.id} style={{ borderTop: `1px solid ${theme.border}`, paddingTop: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span style={{ fontSize: 14 }}>
                {c.title} · <b>{CONTRACT_STATUS_LABEL[c.status]}</b>
              </span>
              <span style={{ fontSize: 12, color: theme.textFaint }}>
                נשלח {formatDateTimeIL(c.sent_at ?? c.created_at)}
                {c.status === 'sent' && (c.viewed_at ? ` · נפתח ${formatDateTimeIL(c.viewed_at)}` : ' · עוד לא נפתח')}
                {c.status === 'signed' && ` · נחתם ע״י ${c.signer_name ?? ''} ב-${formatDateTimeIL(c.signed_at)}`}
              </span>
              <ContractRowActions contract={c} onChanged={load} />
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <div style={{ marginTop: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {draft.usingDefaultTemplate && (
            <p style={{ fontSize: 12, color: theme.warningText, margin: 0 }}>
              זו תבנית ברירת המחדל. כדאי לכתוב פעם אחת את החוזה שלך ב<Link href="/dashboard/contracts" style={{ color: 'inherit' }}>דף החוזים</Link>, והוא ימולא כאן אוטומטית.
            </p>
          )}
          <input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} maxLength={120} style={inputStyle} aria-label="כותרת החוזה" />
          {/* חוזה מיוחד ללקוחה הזו - מחליף את הנוסח בטיוטה בלבד, לא את התבנית */}
          <ContractFileImport onText={(text) => setDraft({ ...draft, body: text })} />
          <textarea
            value={draft.body}
            onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            rows={14}
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.7 }}
            aria-label="נוסח החוזה"
          />
          <span style={{ fontSize: 12, color: theme.textFaint }}>
            פרטי הצילום כבר מולאו. כדאי להשלים את הקווים הריקים (___), כמו סכומים. אחרי השליחה אי אפשר לשנות את הנוסח.
          </span>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} disabled={!draft.clientEmail} />
            {draft.clientEmail ? `לשלוח קישור לחתימה במייל ל-${draft.clientEmail}` : 'אין מייל ללקוחה - תקבלי קישור לשליחה בוואטסאפ'}
          </label>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            <button type="button" onClick={send} disabled={busy} style={{ ...goldButtonStyle, opacity: busy ? 0.6 : 1 }}>
              {busy ? 'שולחת...' : '✍️ שליחה לחתימה'}
            </button>
            <button type="button" onClick={() => setDraft(null)} style={outlineButtonStyle}>
              ביטול
            </button>
          </div>
        </div>
      )}

      {notice && <p style={{ color: theme.successText, fontSize: 13, margin: '0.6rem 0 0' }}>{notice}</p>}
      {error && <p style={{ color: theme.errorText, fontSize: 13, margin: '0.6rem 0 0' }}>{error}</p>}
    </div>
  );
}
