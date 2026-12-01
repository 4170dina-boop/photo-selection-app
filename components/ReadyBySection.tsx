'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { theme, inputStyle, outlineButtonStyle } from '@/lib/theme';
import { formatReadyByHe, readyByClientText, type ReadyBy } from '@/lib/readyBy';

// "מוכן עד" בדף עריכת הגלריה (lib/readyBy.ts): מציג את התאריך שהלקוחה רואה,
// ומאפשר לצלמת לקבוע אותו ידנית או למחוק. נשמר בנפרד מטופס העריכה הראשי
// (app/api/galleries/[id]/ready-by), כמו GalleryPaymentsSection.
export default function ReadyBySection({ galleryId, completed }: { galleryId: string; completed: boolean }) {
  const [readyBy, setReadyBy] = useState<ReadyBy | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/galleries/${galleryId}/ready-by`, { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : { readyBy: null }))
      .then((data) => {
        if (!cancelled) setReadyBy(data.readyBy ?? null);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [galleryId]);

  async function save(date: string | null) {
    setError('');
    setSaving(true);
    try {
      const res = await fetch(`/api/galleries/${galleryId}/ready-by`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ date }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'השמירה נכשלה');
        return;
      }
      setReadyBy(data.readyBy ?? null);
      setEditing(false);
    } catch {
      setError('אין חיבור - נסי שוב');
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return null;

  return (
    <div
      style={{
        margin: '1rem 0', padding: '0.9rem 1rem', borderRadius: 10,
        background: theme.panel, border: `1px solid ${theme.border}`,
      }}
    >
      <p style={{ fontWeight: 700, fontSize: 14, margin: '0 0 0.4rem' }}>📅 מוכן עד</p>

      {!editing && (
        <>
          {readyBy ? (
            <>
              <p style={{ fontSize: 14, margin: 0 }}>
                {formatReadyByHe(readyBy.date)}
                <span style={{ color: theme.textFaint, fontSize: 12 }}>
                  {readyBy.manual ? ' · נקבע ידנית' : ' · חושב אוטומטית'}
                </span>
              </p>
              <p style={{ color: theme.textFaint, fontSize: 12, margin: '0.35rem 0 0' }}>
                {completed
                  ? <>הלקוחה רואה בגלריה: &quot;{readyByClientText(readyBy.date)}&quot;</>
                  : 'הלקוחה תראה את התאריך אחרי שתשלח את הבחירה.'}
              </p>
            </>
          ) : (
            <p style={{ color: theme.textMuted, fontSize: 13, margin: 0 }}>
              {completed ? 'לא נקבע תאריך - הלקוחה לא רואה מתי התמונות יהיו מוכנות.' : 'התאריך יחושב כשהלקוחה תשלח את הבחירה.'}{' '}
              <span style={{ color: theme.textFaint, fontSize: 12 }}>
                (חישוב אוטומטי לפי ימי העבודה ב<Link href="/dashboard/settings" style={{ color: 'inherit' }}>הגדרות</Link>)
              </span>
            </p>
          )}

          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => {
                setDraft(readyBy?.date ?? '');
                setEditing(true);
              }}
              style={{ ...outlineButtonStyle, padding: '0.35rem 0.8rem', fontSize: 13 }}
            >
              {readyBy ? 'שינוי תאריך' : 'קביעת תאריך'}
            </button>
            {readyBy && (
              <button
                type="button"
                onClick={() => save(null)}
                disabled={saving}
                style={{ background: 'none', border: 'none', color: theme.textFaint, fontSize: 12, cursor: 'pointer' }}
              >
                הסרת התאריך
              </button>
            )}
          </div>
        </>
      )}

      {editing && (
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="date" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ ...inputStyle, maxWidth: 180 }} />
          <button
            type="button"
            onClick={() => draft && save(draft)}
            disabled={saving || !draft}
            style={{ ...outlineButtonStyle, padding: '0.35rem 0.8rem', fontSize: 13, opacity: saving || !draft ? 0.6 : 1 }}
          >
            {saving ? 'שומרת...' : 'שמירה'}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            style={{ background: 'none', border: 'none', color: theme.textFaint, fontSize: 12, cursor: 'pointer' }}
          >
            ביטול
          </button>
        </div>
      )}

      {error && <p style={{ color: theme.errorText, fontSize: 12, margin: '0.4rem 0 0' }}>{error}</p>}
    </div>
  );
}
