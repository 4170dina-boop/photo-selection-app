'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { theme, inputStyle, goldButtonStyle, outlineButtonStyle } from '@/lib/theme';
import { CONTRACT_PLACEHOLDERS, CONTRACT_STATUS_LABEL, DEFAULT_CONTRACT_BODY, DEFAULT_CONTRACT_TITLE } from '@/lib/contracts';
import { ContractRowActions, formatDateTimeIL, type ContractRow } from '@/components/ShootContractPanel';
import ContractFileImport from '@/components/ContractFileImport';

// דף החוזים: תבנית החוזה של הצלמת (עם משתנים שמתמלאים מפרטי הצילום) ורשימת
// כל החוזים שנשלחו וסטטוס החתימה. שליחת חוזה עצמה - מתוך צילום ביומן.
export default function ContractsPage() {
  const [title, setTitle] = useState(DEFAULT_CONTRACT_TITLE);
  const [body, setBody] = useState(DEFAULT_CONTRACT_BODY);
  const [isDefault, setIsDefault] = useState(true);
  const [missingTable, setMissingTable] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  // טעינת התבנית נכשלה - לא מאפשרים לשמור, כדי שתבנית הדוגמה לא תדרוס את התבנית האמיתית
  const [templateLoadError, setTemplateLoadError] = useState('');
  const [contracts, setContracts] = useState<ContractRow[]>([]);
  // אחרי העלאת קובץ: הנוסח הקודם, כדי שאפשר יהיה לבטל
  const [imported, setImported] = useState<{ fileName: string; previousBody: string } | null>(null);

  const loadContracts = useCallback(async () => {
    try {
      const res = await fetch('/api/contracts', { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (data.missingTable) setMissingTable(data.message ?? '');
      setContracts(data.contracts ?? []);
    } catch {
      // שקט
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/contracts/template', { cache: 'no-store' });
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          setTitle(data.title);
          setBody(data.body);
          setIsDefault(!!data.isDefault);
          if (data.missingTable) setMissingTable(data.message ?? '');
        } else {
          setTemplateLoadError(data.error ?? 'טעינת התבנית נכשלה');
        }
      } catch {
        setTemplateLoadError('אין חיבור לאינטרנט');
      } finally {
        setLoading(false);
      }
    })();
    loadContracts();
  }, [loadContracts]);

  async function save() {
    if (templateLoadError) return;
    setError('');
    setSaved(false);
    setSaving(true);
    try {
      const res = await fetch('/api/contracts/template', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, body }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'השמירה נכשלה');
        return;
      }
      setSaved(true);
      setIsDefault(false);
    } catch {
      setError('אין חיבור - נסי שוב');
    } finally {
      setSaving(false);
    }
  }

  function insertPlaceholder(token: string) {
    setBody((b) => `${b}${b.endsWith(' ') || b.endsWith('\n') || !b ? '' : ' '}${token}`);
    setSaved(false);
  }

  const panel: React.CSSProperties = { background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 12, padding: '1rem 1.25rem' };

  if (loading) return <p style={{ color: theme.textMuted }}>טוען...</p>;

  const signedCount = contracts.filter((c) => c.status === 'signed').length;
  const waitingCount = contracts.filter((c) => c.status === 'sent').length;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', maxWidth: 760 }}>
      <div>
        <h1 style={{ fontFamily: theme.fontSerif, fontSize: 20, margin: 0 }}>חוזים</h1>
        <p style={{ color: theme.textMuted, fontSize: 13, margin: '0.35rem 0 0' }}>
          כותבים כאן את החוזה פעם אחת. שולחים אותו ללקוחה מתוך צילום ב<Link href="/dashboard/calendar" style={{ color: theme.gold }}>יומן</Link>,
          והיא חותמת באצבע מהטלפון.
        </p>
      </div>

      {templateLoadError && (
        <p role="alert" style={{ background: theme.errorBg, color: theme.errorText, padding: '0.75rem 1rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
          {templateLoadError}. לא ניתן לשמור את התבנית כרגע, כדי לא לדרוס את התבנית השמורה. כדאי לרענן את הדף.
        </p>
      )}

      {missingTable && (
        <p style={{ background: theme.warningBg, color: theme.warningText, padding: '0.75rem 1rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
          {missingTable}
        </p>
      )}

      <section style={{ ...panel, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700 }}>התבנית שלי</span>
          {isDefault && !templateLoadError && <span style={{ fontSize: 12, color: theme.warningText }}>זו תבנית לדוגמה - כדאי להתאים ולשמור</span>}
        </div>

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 14 }}>
          כותרת
          <input value={title} onChange={(e) => { setTitle(e.target.value); setSaved(false); }} maxLength={120} style={inputStyle} />
        </label>

        <ContractFileImport
          onText={(text, fileName) => {
            setImported({ fileName, previousBody: body });
            setBody(text);
            setSaved(false);
          }}
        />
        {imported && (
          <p style={{ background: theme.goldTint, padding: '0.6rem 0.8rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
            הנוסח הוחלף בטקסט מהקובץ &quot;{imported.fileName}&quot;. כדאי לעבור עליו (בעיקר מ-PDF, שם לפעמים השורות נשברות),
            להוסיף משתנים כמו {'{שם_הלקוחה}'} - ואז לשמור.{' '}
            <button
              type="button"
              onClick={() => {
                setBody(imported.previousBody);
                setImported(null);
              }}
              style={{ background: 'none', border: 'none', color: theme.gold, cursor: 'pointer', fontSize: 13, padding: 0, textDecoration: 'underline' }}
            >
              ביטול והחזרת הנוסח הקודם
            </button>
          </p>
        )}

        <label style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 14 }}>
          נוסח החוזה
          <textarea
            value={body}
            onChange={(e) => { setBody(e.target.value); setSaved(false); }}
            rows={22}
            style={{ ...inputStyle, resize: 'vertical', lineHeight: 1.7 }}
          />
        </label>

        <div>
          <p style={{ fontSize: 12, color: theme.textMuted, margin: '0 0 0.4rem' }}>
            משתנים - מתמלאים אוטומטית מפרטי הצילום כששולחים (לחיצה מוסיפה בסוף הנוסח):
          </p>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {CONTRACT_PLACEHOLDERS.map((p) => (
              <button
                key={p.token}
                type="button"
                onClick={() => insertPlaceholder(p.token)}
                title={p.label}
                style={{ ...outlineButtonStyle, padding: '0.2rem 0.55rem', fontSize: 12 }}
              >
                {p.token}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button type="button" onClick={save} disabled={saving || !!missingTable || !!templateLoadError} style={{ ...goldButtonStyle, opacity: saving || missingTable || templateLoadError ? 0.6 : 1 }}>
            {saving ? 'שומרת...' : 'שמירת התבנית'}
          </button>
          {saved && <span style={{ color: theme.successText, fontSize: 13 }}>נשמר ✓</span>}
          {error && <span style={{ color: theme.errorText, fontSize: 13 }}>{error}</span>}
        </div>
        <p style={{ fontSize: 12, color: theme.textFaint, margin: 0 }}>
          שינוי התבנית לא משנה חוזים שכבר נשלחו - כל חוזה נשמר בדיוק כפי שנשלח ונחתם.
        </p>
      </section>

      <section style={panel}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700 }}>חוזים שנשלחו</span>
          {contracts.length > 0 && (
            <span style={{ fontSize: 12, color: theme.textMuted }}>
              {signedCount} נחתמו · {waitingCount} ממתינים
            </span>
          )}
        </div>

        {contracts.length === 0 ? (
          <p style={{ color: theme.textMuted, fontSize: 13, margin: '0.6rem 0 0' }}>
            עוד לא נשלחו חוזים. פותחים צילום ביומן ולוחצים &quot;שליחת חוזה לחתימה&quot;.
          </p>
        ) : (
          <ul style={{ listStyle: 'none', padding: 0, margin: '0.75rem 0 0', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            {contracts.map((c) => (
              <li key={c.id} style={{ borderTop: `1px solid ${theme.border}`, paddingTop: '0.7rem', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                <span style={{ fontSize: 14 }}>
                  <b>{c.client_name}</b> · {c.title} · {CONTRACT_STATUS_LABEL[c.status]}
                </span>
                <span style={{ fontSize: 12, color: theme.textFaint }}>
                  נשלח {formatDateTimeIL(c.sent_at ?? c.created_at)}
                  {c.status === 'sent' && (c.viewed_at ? ` · נפתח ${formatDateTimeIL(c.viewed_at)}` : ' · עוד לא נפתח')}
                  {c.status === 'signed' && ` · נחתם ע״י ${c.signer_name ?? ''} ב-${formatDateTimeIL(c.signed_at)}`}
                </span>
                <ContractRowActions contract={c} onChanged={loadContracts} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
