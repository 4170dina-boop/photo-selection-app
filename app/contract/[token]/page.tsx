'use client';

import { useEffect, useRef, useState } from 'react';
import { paperTheme } from '@/lib/theme';

// דף החתימה של הלקוחה (קישור מהמייל / וואטסאפ): קריאת החוזה, שם מלא, אישור
// וחתימה באצבע או בעכבר. אחרי החתימה - עותק חתום עם כפתור הדפסה / שמירה כ-PDF.
// עיצוב "דף נייר" בהיר (paperTheme ב-lib/theme.ts).

interface ContractView {
  title: string;
  body: string;
  clientName: string;
  status: 'sent' | 'signed' | 'cancelled';
  businessName: string;
  logoUrl: string | null;
  signedAt: string | null;
  signerName: string | null;
  signature: string | null;
}

const C = paperTheme;

function SignaturePad({ onChange }: { onChange: (dataUrl: string | null) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawing = useRef(false);
  const hasInk = useRef(false);
  const last = useRef<{ x: number; y: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let width = 0;
    // רזולוציה אמיתית לפי גודל התצוגה וצפיפות המסך - חתימה חדה גם בטלפון.
    // נקבע מחדש כשהרוחב משתנה (סיבוב הטלפון), אחרת הקו לא מתחת לאצבע והחתימה
    // נמתחת. שינוי גודל מוחק את הקנבס, אז גם החתימה מתאפסת וצריך לחתום שוב.
    function setup() {
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || Math.round(rect.width) === width) return;
      const hadInk = hasInk.current;
      width = Math.round(rect.width);
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(rect.width * ratio);
      canvas.height = Math.round(rect.height * ratio);
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = C.ink;
      drawing.current = false;
      last.current = null;
      hasInk.current = false;
      if (hadInk) onChangeRef.current(null);
    }
    setup();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', setup);
      return () => window.removeEventListener('resize', setup);
    }
    const observer = new ResizeObserver(setup);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function start(e: React.PointerEvent<HTMLCanvasElement>) {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = true;
    last.current = point(e);
  }

  function move(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return;
    const ctx = e.currentTarget.getContext('2d');
    if (!ctx) return;
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(last.current.x, last.current.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    last.current = p;
    hasInk.current = true;
  }

  function end() {
    if (!drawing.current) return;
    drawing.current = false;
    last.current = null;
    if (hasInk.current && canvasRef.current) onChange(canvasRef.current.toDataURL('image/png'));
  }

  function clear() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    hasInk.current = false;
    onChange(null);
  }

  return (
    <div>
      <canvas
        ref={canvasRef}
        onPointerDown={start}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onPointerLeave={end}
        aria-label="תיבת חתימה - חתמי באצבע או בעכבר"
        style={{
          width: '100%', height: 170, display: 'block', touchAction: 'none', cursor: 'crosshair',
          background: C.signatureBg, border: `1.5px dashed ${C.accent}`, borderRadius: 10,
        }}
      />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 6, fontSize: 12, color: C.muted }}>
        <span>✍️ חתמי כאן באצבע או בעכבר</span>
        <button type="button" onClick={clear} style={{ background: 'none', border: 'none', color: C.accentDark, cursor: 'pointer', fontSize: 12, padding: 0 }}>
          ניקוי ולחתום מחדש
        </button>
      </div>
    </div>
  );
}

export default function ContractPage({ params, searchParams }: { params: { token: string }; searchParams?: { preview?: string } }) {
  // ?preview=1 - הצלמת צופה מהדשבורד: לא נספר כ"נפתח" ולא מוצג טופס חתימה
  const preview = searchParams?.preview === '1';
  const [contract, setContract] = useState<ContractView | null>(null);
  const [loadError, setLoadError] = useState('');
  const [signerName, setSignerName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [signature, setSignature] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    try {
      const res = await fetch(`/api/contract/${params.token}${preview ? '?preview=1' : ''}`, { cache: 'no-store' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setLoadError(data.error ?? 'לא הצלחנו לטעון את החוזה');
        return;
      }
      setContract(data);
      setSignerName((prev) => prev || data.clientName || '');
    } catch {
      setLoadError('אין חיבור לאינטרנט - נסי לרענן את הדף');
    }
  }

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!signature) {
      setError('יש לחתום בתיבת החתימה');
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch(`/api/contract/${params.token}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ signerName, signature, agreed }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? 'החתימה נכשלה, נסי שוב');
        if (res.status === 409) await load();
        return;
      }
      await load();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('אין חיבור לאינטרנט - נסי שוב');
    } finally {
      setSubmitting(false);
    }
  }

  const page: React.CSSProperties = { minHeight: '100vh', background: C.bg, color: C.text, padding: '24px 16px 48px', fontFamily: 'var(--font-sans), sans-serif' };
  const paper: React.CSSProperties = { maxWidth: 720, margin: '0 auto', background: C.paper, border: `1px solid ${C.border}`, borderRadius: 14, padding: 'clamp(20px, 5vw, 44px)' };

  if (loadError) {
    return (
      <main dir="rtl" style={page}>
        <div style={{ ...paper, textAlign: 'center' }}>
          <p style={{ fontSize: 18, margin: 0 }}>😕 {loadError}</p>
          <p style={{ color: C.muted, fontSize: 14 }}>אם קיבלת את הקישור מהצלמת, אפשר לבקש ממנה לשלוח אותו שוב.</p>
        </div>
      </main>
    );
  }

  if (!contract) {
    return (
      <main dir="rtl" style={page}>
        <p style={{ textAlign: 'center', color: C.muted }}>טוען את החוזה...</p>
      </main>
    );
  }

  const signed = contract.status === 'signed';
  const signedAtText = contract.signedAt
    ? new Date(contract.signedAt).toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'full', timeStyle: 'short' })
    : '';

  return (
    <main dir="rtl" style={page}>
      <style>{`
        @media print {
          body, main { background: #fff !important; }
          main { padding: 0 !important; }
          .no-print { display: none !important; }
          .paper { border: none !important; padding: 0 !important; }
        }
      `}</style>

      {signed && (
        <div className="no-print" style={{ maxWidth: 720, margin: '0 auto 16px', background: C.successBg, border: `1px solid ${C.successBorder}`, color: C.success, borderRadius: 12, padding: '14px 18px', textAlign: 'center' }}>
          <p style={{ margin: 0, fontWeight: 700, fontSize: 16 }}>✅ החוזה נחתם בהצלחה - תודה!</p>
          <p style={{ margin: '4px 0 10px', fontSize: 13 }}>עותק נשלח גם למייל. אפשר לשמור אותו כקובץ PDF:</p>
          <button
            type="button"
            onClick={() => window.print()}
            style={{ background: C.success, color: C.onSuccess, border: 'none', borderRadius: 8, padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
          >
            🖨️ הדפסה / שמירה כ-PDF
          </button>
        </div>
      )}

      <article className="paper" style={paper}>
        <header style={{ textAlign: 'center', marginBottom: 24 }}>
          {contract.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={contract.logoUrl} alt="" style={{ width: 72, height: 72, objectFit: 'contain', borderRadius: '50%', marginBottom: 8 }} />
          )}
          {contract.businessName && <p style={{ margin: 0, color: C.muted, fontSize: 14 }}>{contract.businessName}</p>}
          <h1 style={{ fontFamily: 'var(--font-serif), serif', fontSize: 26, margin: '6px 0 0' }}>{contract.title}</h1>
        </header>

        {contract.status === 'cancelled' ? (
          <p style={{ textAlign: 'center', color: C.muted }}>החוזה הזה בוטל ע״י הצלמת. אם זו טעות, אפשר לפנות אליה ישירות.</p>
        ) : (
          <div style={{ whiteSpace: 'pre-wrap', lineHeight: 1.9, fontSize: 16, overflowWrap: 'anywhere' }}>{contract.body}</div>
        )}

        {signed && (
          <section style={{ marginTop: 32, paddingTop: 20, borderTop: `1px solid ${C.border}` }}>
            <p style={{ margin: '0 0 6px', fontSize: 14, color: C.muted }}>חתימת הלקוחה:</p>
            {contract.signature && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={contract.signature} alt={`חתימה של ${contract.signerName ?? ''}`} style={{ maxWidth: 320, width: '100%', height: 'auto', display: 'block' }} />
            )}
            <p style={{ margin: '6px 0 0', fontSize: 15 }}>
              <b>{contract.signerName}</b>
            </p>
            <p style={{ margin: '2px 0 0', fontSize: 13, color: C.muted }}>נחתם דיגיטלית · {signedAtText}</p>
          </section>
        )}

        {contract.status === 'sent' && preview && (
          <p className="no-print" style={{ marginTop: 32, paddingTop: 20, borderTop: `1px solid ${C.border}`, textAlign: 'center', color: C.muted, fontSize: 14 }}>
            👁 תצוגה מקדימה - כך הלקוחה רואה את החוזה. טופס החתימה מוצג רק לה, בקישור שנשלח אליה.
          </p>
        )}

        {contract.status === 'sent' && !preview && (
          <form onSubmit={submit} className="no-print" style={{ marginTop: 32, paddingTop: 24, borderTop: `1px solid ${C.border}`, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 15 }}>
              שם מלא
              <input
                value={signerName}
                onChange={(e) => setSignerName(e.target.value)}
                autoComplete="name"
                maxLength={120}
                required
                style={{ fontSize: 16, padding: '10px 12px', border: `1px solid ${C.border}`, borderRadius: 8, background: C.inputBg, color: C.text }}
              />
            </label>

            <div>
              <p style={{ margin: '0 0 6px', fontSize: 15 }}>חתימה</p>
              <SignaturePad onChange={setSignature} />
            </div>

            <label style={{ display: 'flex', gap: 10, alignItems: 'flex-start', fontSize: 15, cursor: 'pointer', lineHeight: 1.5 }}>
              <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} style={{ width: 20, height: 20, marginTop: 2, flexShrink: 0 }} />
              קראתי את החוזה ואני מסכימה לכל תנאיו. ידוע לי שהחתימה הדיגיטלית מחייבת כמו חתימה בכתב יד.
            </label>

            {error && <p style={{ margin: 0, color: C.error, fontSize: 14 }}>{error}</p>}

            <button
              type="submit"
              disabled={submitting || !agreed}
              style={{
                background: `linear-gradient(135deg, ${C.accentBright}, ${C.accent})`, color: C.accentText, border: 'none', borderRadius: 10,
                padding: '14px 20px', fontSize: 16, fontWeight: 700, cursor: submitting || !agreed ? 'default' : 'pointer',
                opacity: submitting || !agreed ? 0.55 : 1, minHeight: 48,
              }}
            >
              {submitting ? 'שולחת...' : '✍️ חתימה ושליחה'}
            </button>
          </form>
        )}
      </article>
    </main>
  );
}
