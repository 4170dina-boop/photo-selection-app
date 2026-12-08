'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { theme, goldButtonStyle, outlineButtonStyle, headingStyle } from '@/lib/theme';

// "🧹 לפני שליחה" (משימה 25, previews/task25-hide-photos.html) - המערכת מציעה
// תמונות כמעט כפולות ותמונות שאולי מטושטשות (app/api/galleries/[id]/before-send),
// והצלמת מחליטה מה להסתיר מהלקוחה (app/api/galleries/[id]/hidden). שום תמונה
// לא נמחקת ושום דבר לא מוסתר לבד.

type Locked = 'selected' | 'gift' | null;
type Photo = { id: string; number: number; thumbnailUrl: string; hidden: boolean; locked: Locked };
type Group = { ids: string[]; bestId: string };
type Blurry = { id: string; level: 'low' | 'veryLow' };
type Tab = 'similar' | 'blurry' | 'hidden';

const LOCK_TEXT: Record<'selected' | 'gift', string> = {
  selected: 'הלקוחה כבר סימנה',
  gift: 'תמונת מתנה',
};

export default function BeforeSendPage({ params }: { params: { id: string } }) {
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [blurry, setBlurry] = useState<Blurry[]>([]);
  const [clientName, setClientName] = useState<string | null>(null);
  const [hiddenAvailable, setHiddenAvailable] = useState(true);
  const [similarAvailable, setSimilarAvailable] = useState(true);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('similar');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    fetch(`/api/galleries/${params.id}/before-send`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'טעינה נכשלה');
        setPhotos(data.photos);
        setGroups(data.similarGroups);
        setBlurry(data.blurry);
        setClientName(data.clientName);
        setHiddenAvailable(!!data.hiddenAvailable);
        setSimilarAvailable(!!data.similarAvailable);
        // פותחים בלשונית שיש בה משהו
        if (data.similarGroups.length === 0 && data.blurry.length > 0) setTab('blurry');
      })
      .catch((e) => setLoadError(e.message))
      .finally(() => setLoading(false));
  }, [params.id]);

  const byId = useMemo(() => new Map(photos.map((p) => [p.id, p])), [photos]);
  const hiddenPhotos = photos.filter((p) => p.hidden);
  const visibleCount = photos.length - hiddenPhotos.length;

  // הודעה קצרה שנעלמת לבד
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), message.error ? 6000 : 2500);
    return () => clearTimeout(timer);
  }, [message]);

  const setHidden = useCallback(
    async (ids: string[], hidden: boolean) => {
      const targets = ids.filter((id) => byId.get(id)?.hidden !== hidden && (!hidden || !byId.get(id)?.locked));
      if (targets.length === 0) return;
      setBusy(true);
      try {
        const res = await fetch(`/api/galleries/${params.id}/hidden`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ photoIds: targets, hidden }),
        });
        const data = await res.json().catch(() => ({}));
        const updated = new Set<string>(data.updated ?? []);
        if (updated.size > 0) {
          setPhotos((prev) => prev.map((p) => (updated.has(p.id) ? { ...p, hidden } : p)));
        }
        // השרת לא מסתיר תמונה שסומנה בינתיים - מעדכנים את הנעילה במסך
        const skipped: { id: string; reason: 'selected' | 'gift' }[] = data.skipped ?? [];
        if (skipped.length > 0) {
          const reasons = new Map(skipped.map((s) => [s.id, s.reason]));
          setPhotos((prev) => prev.map((p) => (reasons.has(p.id) ? { ...p, locked: reasons.get(p.id)! } : p)));
        }
        if (!res.ok) {
          setMessage({ text: data.error ?? 'השמירה נכשלה, נסי שוב', error: true });
        } else if (skipped.length > 0) {
          setMessage({ text: `${updated.size} הוסתרו. ${skipped.length} לא הוסתרו כי הלקוחה כבר סימנה אותן או שהן מתנה.`, error: true });
        } else if (hidden) {
          setMessage({ text: updated.size === 1 ? 'התמונה הוסתרה מהלקוחה' : `${updated.size} תמונות הוסתרו מהלקוחה` });
        } else {
          setMessage({ text: updated.size === 1 ? 'התמונה חזרה ללקוחה' : `${updated.size} תמונות חזרו ללקוחה` });
        }
      } catch {
        setMessage({ text: 'השמירה נכשלה - בדקי את החיבור לאינטרנט', error: true });
      } finally {
        setBusy(false);
      }
    },
    [byId, params.id]
  );

  function renderPhoto(id: string, opts: { isBest?: boolean; badge?: string } = {}) {
    const photo = byId.get(id);
    if (!photo) return null;
    const lockedText = photo.locked && !photo.hidden ? LOCK_TEXT[photo.locked] : null;
    return (
      <div
        key={id}
        style={{
          position: 'relative', borderRadius: 4, overflow: 'hidden', background: theme.panelInput,
          border: `2px solid ${opts.isBest ? theme.green : 'transparent'}`,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={photo.thumbnailUrl}
          alt={`תמונה ${photo.number}`}
          loading="lazy"
          decoding="async"
          style={{ width: '100%', aspectRatio: '3/4', objectFit: 'cover', display: 'block', opacity: photo.hidden ? 0.25 : 1 }}
        />
        <span
          style={{
            position: 'absolute', top: 4, insetInlineStart: 4, background: 'rgba(15,22,38,0.8)', color: theme.text,
            fontSize: 11, padding: '1px 6px', borderRadius: 3,
          }}
        >
          {photo.number}
        </span>
        {opts.isBest && !photo.hidden && (
          <span
            style={{
              position: 'absolute', bottom: 40, insetInlineStart: 4, background: theme.successBg, color: theme.successText,
              fontSize: 10.5, padding: '2px 6px', borderRadius: 3, backdropFilter: 'blur(4px)',
            }}
          >
            ✓ הכי חדה
          </span>
        )}
        {opts.badge && !photo.hidden && (
          <span
            style={{
              position: 'absolute', bottom: 40, insetInlineStart: 4, background: 'rgba(15,22,38,0.8)', color: theme.warningText,
              fontSize: 10.5, padding: '2px 6px', borderRadius: 3,
            }}
          >
            {opts.badge}
          </span>
        )}
        {photo.hidden && (
          <div
            style={{
              position: 'absolute', inset: '0 0 36px', display: 'flex', flexDirection: 'column', alignItems: 'center',
              justifyContent: 'center', color: theme.textMuted, fontSize: 12, gap: 2,
            }}
          >
            <span aria-hidden>🙈</span>
            <span>מוסתרת</span>
          </div>
        )}
        <button
          type="button"
          disabled={busy || !hiddenAvailable || !!lockedText}
          onClick={() => setHidden([id], !photo.hidden)}
          title={lockedText ? `${lockedText} - אי אפשר להסתיר` : undefined}
          style={{
            width: '100%', minHeight: 36, border: 'none', borderTop: `1px solid ${theme.border}`,
            background: theme.panelInput, color: photo.hidden ? theme.goldBright : theme.textMuted,
            fontSize: 12, fontWeight: 700, cursor: busy || lockedText ? 'default' : 'pointer', fontFamily: theme.fontSans,
            opacity: !hiddenAvailable ? 0.5 : 1,
          }}
        >
          {lockedText ?? (photo.hidden ? '↩ החזרה' : '🙈 הסתרה')}
        </button>
      </div>
    );
  }

  const grid: React.CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(104px, 1fr))', gap: 8 };
  const card: React.CSSProperties = {
    background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 8, padding: 12, marginBottom: 12,
  };
  const smallOutline: React.CSSProperties = { ...outlineButtonStyle, minHeight: 36, padding: '0 10px', fontSize: 12 };
  const groupHiddenCount = groups.reduce((n, g) => n + g.ids.filter((id) => byId.get(id)?.hidden).length, 0);

  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: 'similar', label: 'כמעט כפולות', count: groups.length },
    { key: 'blurry', label: 'אולי מטושטשות', count: blurry.length },
    { key: 'hidden', label: 'מוסתרות', count: hiddenPhotos.length },
  ];

  return (
    <div dir="rtl" style={{ maxWidth: 760, margin: '0 auto', padding: '1rem 12px 6rem', color: theme.text, fontFamily: theme.fontSans }}>
      <Link href={`/dashboard/upload/${params.id}`} style={{ color: theme.textMuted, fontSize: 14 }}>
        → חזרה לגלריה
      </Link>
      <h1 style={{ ...headingStyle, fontSize: 22, margin: '0.6rem 0 0.2rem' }}>🧹 לפני שליחה</h1>
      <p style={{ color: theme.textMuted, fontSize: 13, margin: '0 0 0.75rem' }}>
        {clientName ? `${clientName} · ` : ''}
        {photos.length} תמונות
      </p>

      {loadError && <p style={{ color: theme.errorText }}>{loadError}</p>}
      {loading && <p style={{ color: theme.textMuted }}>טוענת…</p>}

      {!loading && !loadError && (
        <>
          <div style={{ ...card, color: theme.textMuted, fontSize: 13, lineHeight: 1.6 }}>
            💡 <b style={{ color: theme.text }}>שום תמונה לא נמחקת.</b> תמונה מוסתרת נשארת אצלך, והלקוחה פשוט לא רואה אותה
            (גם לא במייל הבחירה). אפשר להחזיר בכל רגע. המספרים של שאר התמונות לא משתנים.
          </div>

          {!hiddenAvailable && (
            <p style={{ background: theme.warningBg, color: theme.warningText, padding: '0.75rem 1rem', borderRadius: 8, fontSize: 13 }}>
              כדי להסתיר תמונות צריך להריץ קודם את ה-SQL של &quot;הסתרת תמונות&quot; (בסוף supabase/schema.sql) ב-Supabase.
            </p>
          )}

          <div role="tablist" style={{ display: 'flex', gap: 6, overflowX: 'auto', paddingBottom: 10 }}>
            {tabs.map((t) => (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={tab === t.key}
                onClick={() => setTab(t.key)}
                style={{
                  ...outlineButtonStyle, flex: 'none', padding: '0 12px',
                  borderColor: tab === t.key ? theme.gold : theme.border,
                  color: tab === t.key ? theme.goldBright : theme.textMuted,
                  background: tab === t.key ? theme.goldTint : 'transparent',
                }}
              >
                {t.label} <span style={{ fontWeight: 400, opacity: 0.8 }}>({t.count})</span>
              </button>
            ))}
          </div>

          {tab === 'similar' && (
            <>
              {groups.length > 0 && (
                <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                  {[
                    { n: groups.length, label: 'קבוצות דומות' },
                    { n: groups.reduce((s, g) => s + g.ids.length, 0), label: 'תמונות בקבוצות' },
                    { n: groupHiddenCount, label: 'הוסתרו' },
                  ].map((s) => (
                    <div key={s.label} style={{ ...card, flex: 1, textAlign: 'center', padding: 10, marginBottom: 0 }}>
                      <div style={{ fontFamily: theme.fontSerif, fontSize: 22, color: theme.goldBright }}>{s.n}</div>
                      <div style={{ fontSize: 11.5, color: theme.textMuted }}>{s.label}</div>
                    </div>
                  ))}
                </div>
              )}
              {groups.map((g, i) => {
                const others = g.ids.filter((id) => id !== g.bestId);
                return (
                  <div key={g.ids[0]} style={card}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>
                        קבוצה {i + 1} · {g.ids.length} תמונות
                      </div>
                      <button
                        type="button"
                        style={smallOutline}
                        disabled={busy || !hiddenAvailable}
                        onClick={async () => {
                          await setHidden(others, true);
                          // אם החדה עצמה הוסתרה קודם - מחזירים אותה, כדי שתישאר תמונה אחת מהרצף
                          if (byId.get(g.bestId)?.hidden) await setHidden([g.bestId], false);
                        }}
                      >
                        להשאיר רק את ✓
                      </button>
                    </div>
                    <div style={grid}>{g.ids.map((id) => renderPhoto(id, { isBest: id === g.bestId }))}</div>
                  </div>
                );
              })}
              {groups.length === 0 && (
                <p style={{ textAlign: 'center', color: theme.textFaint, padding: '2rem 0', fontSize: 13 }}>
                  {similarAvailable
                    ? 'לא נמצאו תמונות כמעט כפולות 🎉'
                    : 'זיהוי תמונות דומות עוד לא פעיל (צריך להריץ את ה-SQL של "פרקים ותמונות דומות").'}
                </p>
              )}
            </>
          )}

          {tab === 'blurry' && (
            <>
              {blurry.length > 0 ? (
                <div style={card}>
                  <p style={{ color: theme.textMuted, fontSize: 13, margin: '0 0 10px', lineHeight: 1.6 }}>
                    לפי ציון החדות שחושב בהעלאה. <b style={{ color: theme.text }}>זו רק הצעה</b> - לפעמים טשטוש הוא בכוונה
                    (רקע, תנועה), ותמונה עם מעט פרטים (שמיים, קיר) יכולה לקבל ציון נמוך גם כשהיא חדה.
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                    <div style={{ fontSize: 14, fontWeight: 700 }}>{blurry.length} תמונות עם חדות נמוכה</div>
                    <button
                      type="button"
                      style={smallOutline}
                      disabled={busy || !hiddenAvailable}
                      onClick={() => setHidden(blurry.map((b) => b.id), true)}
                    >
                      🙈 הסתרת כולן
                    </button>
                  </div>
                  <div style={grid}>
                    {blurry.map((b) => renderPhoto(b.id, { badge: b.level === 'veryLow' ? 'חדות נמוכה מאוד' : 'חדות נמוכה' }))}
                  </div>
                </div>
              ) : (
                <p style={{ textAlign: 'center', color: theme.textFaint, padding: '2rem 0', fontSize: 13 }}>
                  לא נמצאו תמונות שאולי מטושטשות 🎉
                </p>
              )}
            </>
          )}

          {tab === 'hidden' && (
            <div style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 700 }}>תמונות שהלקוחה לא רואה</div>
                {hiddenPhotos.length > 0 && (
                  <button
                    type="button"
                    style={smallOutline}
                    disabled={busy}
                    onClick={() => setHidden(hiddenPhotos.map((p) => p.id), false)}
                  >
                    ↩ החזרת כולן
                  </button>
                )}
              </div>
              {hiddenPhotos.length > 0 ? (
                <div style={grid}>{hiddenPhotos.map((p) => renderPhoto(p.id))}</div>
              ) : (
                <p style={{ textAlign: 'center', color: theme.textFaint, padding: '1.5rem 0', fontSize: 13, margin: 0 }}>
                  עוד לא הוסתרה אף תמונה
                </p>
              )}
            </div>
          )}
        </>
      )}

      {!loading && !loadError && (
        <div
          style={{
            position: 'fixed', bottom: 0, insetInline: 0, background: theme.bg, borderTop: `1px solid ${theme.border}`,
            padding: '10px 16px', zIndex: 20,
          }}
        >
          <div style={{ maxWidth: 736, margin: '0 auto', display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 13, color: theme.textMuted }} aria-live="polite">
              הלקוחה תראה <b style={{ color: theme.text }}>{visibleCount}</b> מתוך {photos.length}
            </div>
            <Link href={`/dashboard/galleries/${params.id}/edit`} style={{ ...goldButtonStyle, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
              ✓ סיימתי
            </Link>
          </div>
        </div>
      )}

      {message && (
        <div
          role="status"
          style={{
            position: 'fixed', bottom: 72, left: '50%', transform: 'translateX(-50%)', zIndex: 30, maxWidth: '90vw',
            background: theme.panel, border: `1px solid ${message.error ? theme.errorText : theme.borderLight}`,
            color: message.error ? theme.errorText : theme.text, padding: '10px 16px', borderRadius: 6, fontSize: 13,
          }}
        >
          {message.text}
        </div>
      )}
    </div>
  );
}
