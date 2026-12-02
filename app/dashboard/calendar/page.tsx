'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { theme, inputStyle, goldButtonStyle, outlineButtonStyle } from '@/lib/theme';
import { israelDateString, daysBetweenDateStrings } from '@/lib/israelTime';
import {
  buildMonthGrid,
  monthRange,
  formatShootTime,
  formatShootDateLabel,
  daysUntilLabel,
  compareShoots,
} from '@/lib/shoots';
import { buildMiniSessionSlots } from '@/lib/miniSessions';
import EmailInput from '@/components/EmailInput';
import { createClient } from '@/lib/supabase/client';
import { googleMapsUrl, wazeUrl } from '@/lib/navLinks';
import ShootContractPanel from '@/components/ShootContractPanel';

// יומן צילומים - תצוגת חודש + רשימת הצילומים הקרובים, ויצירה/עריכה/מחיקה של
// צילום. הנתונים מ-app/api/shoots (session הצלמת + RLS). התזכורות ללקוחה
// והסיכום היומי לצלמת נשלחים אוטומטית מ-app/api/cron/tick (ראו lib/shoots.ts).

interface Shoot {
  id: string;
  shoot_date: string;
  start_time: string;
  location: string;
  notes: string | null;
  client_id: string;
  gallery_id: string | null;
  confirmation_sent_at: string | null;
  reminder_sent_at: string | null;
  clients: { full_name: string; email: string } | null;
}

interface ClientOption {
  id: string;
  full_name: string;
  email: string;
}

interface GalleryOption {
  id: string;
  client_id: string;
  created_at: string;
  client_name: string;
}

interface FormState {
  shootId: string | null; // null = צילום חדש
  clientMode: 'existing' | 'new';
  clientId: string;
  clientName: string;
  clientEmail: string;
  shootDate: string;
  startTime: string;
  location: string;
  notes: string;
  galleryId: string;
  sendEmail: boolean; // ביצירה: אישור ללקוחה (ברירת מחדל מופעל). בעריכה: שליחת הפרטים המעודכנים (ברירת מחדל כבוי).
}

interface MiniSession {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
  duration_minutes: number;
  price: number | null;
  deposit: number | null;
  notes: string | null;
  is_active: boolean;
  created_at: string;
}

interface MiniSessionFormState {
  date: string;
  startTime: string;
  endTime: string;
  durationMinutes: string;
  sessionCount: string;
  price: string;
  deposit: string;
  notes: string;
}

interface MiniSessionBooking {
  id: string;
  mini_session_id: string;
  client_name: string;
  phone: string;
  email: string;
  selected_slot: string;
  notes: string | null;
  status: 'pending' | 'confirmed' | 'cancelled';
  created_at: string;
}

const HEBREW_MONTHS = [
  'ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני',
  'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר',
];
const WEEKDAY_HEADERS = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];

const panelStyle: React.CSSProperties = {
  background: theme.panel,
  border: `1px solid ${theme.border}`,
  borderRadius: 10,
  padding: '1rem',
};

const labelStyle: React.CSSProperties = { display: 'flex', flexDirection: 'column', gap: '0.35rem', fontSize: 14 };

function emptyForm(date: string, clients: ClientOption[]): FormState {
  return {
    shootId: null,
    clientMode: clients.length > 0 ? 'existing' : 'new',
    clientId: '',
    clientName: '',
    clientEmail: '',
    shootDate: date,
    startTime: '10:00',
    location: '',
    notes: '',
    galleryId: '',
    sendEmail: true,
  };
}

export default function CalendarPage() {
  const today = israelDateString(new Date());
  const [year, setYear] = useState(() => Number(today.slice(0, 4)));
  const [month, setMonth] = useState(() => Number(today.slice(5, 7)));
  // קישור ההרשמה למרתונים של הצלמת הזו בלבד (/mini-sessions?p=<photographers.id>)
  const [miniSessionsLink, setMiniSessionsLink] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);
  useEffect(() => {
    createClient()
      .from('photographers')
      .select('id')
      .maybeSingle()
      .then(({ data }) => {
        const id = (data as { id?: string } | null)?.id;
        if (id) setMiniSessionsLink(`${window.location.origin}/mini-sessions?p=${id}`);
      });
  }, []);
  async function copyMiniSessionsLink() {
    if (!miniSessionsLink) return;
    try {
      await navigator.clipboard.writeText(miniSessionsLink);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      window.prompt('העתיקי את הקישור:', miniSessionsLink);
    }
  }

  const [monthShoots, setMonthShoots] = useState<Shoot[]>([]);
  const [upcoming, setUpcoming] = useState<Shoot[]>([]);
  const [miniSessions, setMiniSessions] = useState<MiniSession[]>([]);
  const [miniSessionBookings, setMiniSessionBookings] = useState<Record<string, MiniSessionBooking[]>>({});
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [galleries, setGalleries] = useState<GalleryOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [miniSessionError, setMiniSessionError] = useState('');
  const [miniSessionNotice, setMiniSessionNotice] = useState('');

  const [form, setForm] = useState<FormState | null>(null);
  const [miniSessionForm, setMiniSessionForm] = useState<MiniSessionFormState>({
    date: today,
    startTime: '09:00',
    endTime: '10:00',
    durationMinutes: '20',
    sessionCount: '3',
    price: '150',
    deposit: '50',
    notes: '',
  });
  // מרתונים לא קורים כל הזמן - האזור סגור כברירת מחדל, מתחת ליומן
  const [miniSessionsOpen, setMiniSessionsOpen] = useState(false);
  // עריכת מרתון קיים - אותו טופס, ושמירה ב-PATCH במקום יצירה חדשה
  const [editingMiniSessionId, setEditingMiniSessionId] = useState<string | null>(null);
  const [miniSessionBusyId, setMiniSessionBusyId] = useState<string | null>(null);
  const miniSessionFormRef = useRef<HTMLFormElement | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deletedShootData, setDeletedShootData] = useState<{ clientId: string; shootDate: string; startTime: string; location: string; notes: string; galleryId: string } | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadOptions(true);
    loadUpcoming();
  }, []);

  const monthRequestRef = useRef(0);
  useEffect(() => {
    loadMonth(year, month);
    loadMiniSessionsRange();
  }, [year, month]);

  async function loadMiniSessionsRange() {
    const { from, to } = monthRange(year, month);
    const res = await fetch(`/api/mini-sessions?from=${from}&to=${to}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setMiniSessionError(data.error ?? 'טעינת מיני-סשנים נכשלה');
      return;
    }
    const data = await res.json();
    const items = data.miniSessions ?? [];
    setMiniSessions(items);
    setMiniSessionError('');

    const bookingsBySession: Record<string, MiniSessionBooking[]> = {};
    await Promise.all(
      items.map(async (miniSession: MiniSession) => {
        const bookingsRes = await fetch(`/api/mini-sessions/bookings?miniSessionId=${encodeURIComponent(miniSession.id)}`);
        if (!bookingsRes.ok) return;
        const bookingsData = await bookingsRes.json().catch(() => ({ bookings: [] }));
        bookingsBySession[miniSession.id] = bookingsData.bookings ?? [];
      })
    );
    setMiniSessionBookings(bookingsBySession);
  }

  async function updateBookingStatus(bookingId: string, status: 'confirmed' | 'cancelled') {
    const res = await fetch('/api/mini-sessions/bookings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bookingId, status }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMiniSessionError(data.error ?? 'עדכון ההזמנה נכשל');
      return;
    }
    setMiniSessionNotice(status === 'confirmed' ? 'ההזמנה אושרה' : 'ההזמנה בוטלה');
    await loadMiniSessionsRange();
  }

  async function loadOptions(prefillFromUrl = false) {
    const res = await fetch('/api/shoots/options');
    if (res.ok) {
      const data = await res.json();
      const options: ClientOption[] = data.clients ?? [];
      setClients(options);
      setGalleries(data.galleries ?? []);
      if (prefillFromUrl) openPrefilledFromUrl(options);
    }
  }

  // ?name=&email= - "צילום חדש" מדף הלקוחה (app/dashboard/clients/[key]):
  // פותחים טופס צילום חדש עם הלקוחה הקיימת (לפי מייל), או כלקוחה חדשה ממולאת.
  function openPrefilledFromUrl(options: ClientOption[]) {
    const params = new URLSearchParams(window.location.search);
    const name = params.get('name')?.trim() ?? '';
    const email = params.get('email')?.trim() ?? '';
    if (!name && !email) return;
    const existing = email ? options.find((c) => c.email.trim().toLowerCase() === email.toLowerCase()) : undefined;
    const base = emptyForm(today, options);
    setForm(
      existing
        ? { ...base, clientMode: 'existing', clientId: existing.id }
        : { ...base, clientMode: 'new', clientName: name, clientEmail: email }
    );
  }

  async function loadUpcoming() {
    const res = await fetch('/api/shoots');
    if (res.ok) {
      const data = await res.json();
      setUpcoming(data.shoots ?? []);
    } else {
      const data = await res.json().catch(() => ({}));
      setError(data.error ?? 'טעינת הצילומים נכשלה');
    }
    setLoading(false);
  }

  async function loadMonth(y: number, m: number) {
    // מעבר מהיר בין חודשים - תשובה ישנה שמגיעה אחרי החדשה לא דורסת אותה
    const requestId = ++monthRequestRef.current;
    const { from, to } = monthRange(y, m);
    try {
      const res = await fetch(`/api/shoots?from=${from}&to=${to}`);
      if (!res.ok) return;
      const data = await res.json();
      if (requestId !== monthRequestRef.current) return;
      setMonthShoots(data.shoots ?? []);
    } catch {
      // שגיאת רשת - החודש פשוט נשאר כמו שהוא
    }
  }

  function refreshAll() {
    loadMonth(year, month);
    loadUpcoming();
    loadOptions();
    loadMiniSessionsRange();
  }

  // שעת הסיום נגזרת ממספר המיני-סשנים ומהמשך של כל אחד (במקום להקליד שעת סיום)
  const miniSessionEndTime = (() => {
    const [hh, mm] = miniSessionForm.startTime.split(':').map(Number);
    const duration = Number(miniSessionForm.durationMinutes);
    const count = Number(miniSessionForm.sessionCount);
    if (!Number.isFinite(hh) || !Number.isFinite(mm) || !(duration > 0) || !Number.isInteger(count) || count < 1) return null;
    const end = hh * 60 + mm + duration * count;
    if (end > 24 * 60 - 1) return null;
    return `${String(Math.floor(end / 60)).padStart(2, '0')}:${String(end % 60).padStart(2, '0')}`;
  })();
  const miniSessionPreviewSlots = miniSessionEndTime
    ? buildMiniSessionSlots(miniSessionForm.date, Number(miniSessionForm.durationMinutes), miniSessionForm.startTime, miniSessionEndTime)
    : [];

  async function handleMiniSessionSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMiniSessionError('');
    setMiniSessionNotice('');

    if (!miniSessionEndTime) {
      setMiniSessionError('בדקי את שעת ההתחלה, המשך ומספר המיני-סשנים - המרתון חייב להסתיים עד חצות');
      return;
    }
    const payload = {
      date: miniSessionForm.date,
      startTime: miniSessionForm.startTime,
      endTime: miniSessionEndTime,
      durationMinutes: Number(miniSessionForm.durationMinutes),
      price: miniSessionForm.price === '' ? null : Number(miniSessionForm.price),
      deposit: miniSessionForm.deposit === '' ? null : Number(miniSessionForm.deposit),
      notes: miniSessionForm.notes.trim() || null,
    };

    const res = await fetch(editingMiniSessionId ? `/api/mini-sessions/${editingMiniSessionId}` : '/api/mini-sessions', {
      method: editingMiniSessionId ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setMiniSessionError(data.error ?? 'שמירת המיני-סשן נכשלה');
      return;
    }

    setMiniSessionNotice(editingMiniSessionId ? 'השינויים נשמרו' : 'המרתון נשמר');
    setEditingMiniSessionId(null);
    setMiniSessionForm({
      date: miniSessionForm.date,
      startTime: '09:00',
      endTime: '10:00',
      durationMinutes: '20',
      sessionCount: '3',
      price: '150',
      deposit: '50',
      notes: '',
    });
    loadMiniSessionsRange();
  }

  function startEditMiniSession(miniSession: MiniSession) {
    const start = miniSession.start_time.slice(0, 5);
    const end = miniSession.end_time.slice(0, 5);
    const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const count = Math.max(1, Math.floor((toMinutes(end) - toMinutes(start)) / miniSession.duration_minutes));
    setMiniSessionError('');
    setMiniSessionNotice('');
    setEditingMiniSessionId(miniSession.id);
    setMiniSessionForm({
      date: miniSession.date,
      startTime: start,
      endTime: end,
      durationMinutes: String(miniSession.duration_minutes),
      sessionCount: String(count),
      price: miniSession.price === null ? '' : String(miniSession.price),
      deposit: miniSession.deposit === null ? '' : String(miniSession.deposit),
      notes: miniSession.notes ?? '',
    });
    miniSessionFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function cancelEditMiniSession() {
    setEditingMiniSessionId(null);
    setMiniSessionError('');
    setMiniSessionForm((prev) => ({ ...prev, startTime: '09:00', endTime: '10:00', durationMinutes: '20', sessionCount: '3', price: '150', deposit: '50', notes: '' }));
  }

  async function toggleMiniSessionActive(miniSession: MiniSession) {
    setMiniSessionBusyId(miniSession.id);
    setMiniSessionError('');
    try {
      const res = await fetch(`/api/mini-sessions/${miniSession.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !miniSession.is_active }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMiniSessionError(data.error ?? 'העדכון נכשל');
        return;
      }
      await loadMiniSessionsRange();
    } finally {
      setMiniSessionBusyId(null);
    }
  }

  async function deleteMiniSession(miniSession: MiniSession) {
    const booked = (miniSessionBookings[miniSession.id] ?? []).filter((b) => b.status !== 'cancelled').length;
    const question = booked > 0
      ? `יש ${booked} לקוחות שנרשמו למרתון הזה. למחוק אותו יחד עם ההרשמות? (הן לא יקבלו הודעה)`
      : 'למחוק את המרתון?';
    if (!window.confirm(question)) return;
    setMiniSessionBusyId(miniSession.id);
    setMiniSessionError('');
    try {
      const res = await fetch(`/api/mini-sessions/${miniSession.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setMiniSessionError(data.error ?? 'המחיקה נכשלה');
        return;
      }
      if (editingMiniSessionId === miniSession.id) cancelEditMiniSession();
      await loadMiniSessionsRange();
    } finally {
      setMiniSessionBusyId(null);
    }
  }

  function shiftMonth(delta: number) {
    const index = year * 12 + (month - 1) + delta;
    setYear(Math.floor(index / 12));
    setMonth((index % 12) + 1);
  }

  function goToToday() {
    setYear(Number(today.slice(0, 4)));
    setMonth(Number(today.slice(5, 7)));
  }

  function openNew(date: string) {
    setForm(emptyForm(date < today ? today : date, clients));
    setFormError('');
    setNotice('');
    setDeletedShootData(null);
    setConfirmingDelete(false);
  }

  function openEdit(shoot: Shoot) {
    // רשימת הלקוחות מסוננת לפי מייל (ראו app/api/shoots/options), אז ייתכן
    // שהשורה המקושרת לצילום לא ברשימה - מוסיפים אותה כדי שהבחירה תוצג נכון.
    if (shoot.clients && !clients.some((c) => c.id === shoot.client_id)) {
      setClients((prev) => [{ id: shoot.client_id, full_name: shoot.clients!.full_name, email: shoot.clients!.email }, ...prev]);
    }
    setForm({
      shootId: shoot.id,
      clientMode: 'existing',
      clientId: shoot.client_id,
      clientName: '',
      clientEmail: '',
      shootDate: shoot.shoot_date,
      startTime: formatShootTime(shoot.start_time),
      location: shoot.location,
      notes: shoot.notes ?? '',
      galleryId: shoot.gallery_id ?? '',
      sendEmail: false,
    });
    setFormError('');
    setNotice('');
    setDeletedShootData(null);
    setConfirmingDelete(false);
  }

  function updateForm(patch: Partial<FormState>) {
    setForm((prev) => (prev ? { ...prev, ...patch } : prev));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setFormError('');

    if (form.clientMode === 'existing' && !form.clientId) {
      setFormError('בחרי לקוחה מהרשימה, או הוסיפי לקוחה חדשה');
      return;
    }

    setSaving(true);
    const isNew = form.shootId === null;
    const payload: Record<string, unknown> = {
      shootDate: form.shootDate,
      startTime: form.startTime,
      location: form.location,
      notes: form.notes,
      galleryId: form.galleryId || null,
    };
    if (form.clientMode === 'existing') payload.clientId = form.clientId;
    else {
      payload.clientName = form.clientName;
      payload.clientEmail = form.clientEmail;
    }
    if (isNew) payload.sendConfirmation = form.sendEmail;
    else payload.sendUpdate = form.sendEmail;

    const res = await fetch(isNew ? '/api/shoots' : `/api/shoots/${form.shootId}`, {
      method: isNew ? 'POST' : 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    setSaving(false);

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      setFormError(data.error ?? 'שמירת הצילום נכשלה');
      return;
    }

    const wantedEmail = form.sendEmail;
    let message = isNew ? 'הצילום נשמר ביומן' : 'השינויים נשמרו';
    if (wantedEmail) {
      // emailCooldown: השינויים נשמרו, אבל המייל דולג כי נשלח ממש עכשיו
      // (מגבלת קצב בשרת, ראו app/api/shoots/[id]/route.ts)
      message += data.emailSent
        ? ' - ונשלח מייל ללקוחה ✓'
        : data.emailCooldown?.message
          ? ` - אבל המייל לא נשלח: ${data.emailCooldown.message}`
          : ' - אבל שליחת המייל ללקוחה נכשלה';
    }
    setNotice(message);
    setForm(null);

    // אם הצילום בחודש אחר מזה שמוצג - עוברים אליו, כדי שהצלמת תראה אותו מיד
    const savedYear = Number(form.shootDate.slice(0, 4));
    const savedMonth = Number(form.shootDate.slice(5, 7));
    if (savedYear !== year || savedMonth !== month) {
      setYear(savedYear);
      setMonth(savedMonth);
      loadUpcoming();
      loadOptions();
    } else {
      refreshAll();
    }
  }

  async function handleDelete() {
    if (!form?.shootId) return;
    const backup = { clientId: form.clientId, shootDate: form.shootDate, startTime: form.startTime, location: form.location, notes: form.notes, galleryId: form.galleryId };
    setSaving(true);
    const res = await fetch(`/api/shoots/${form.shootId}`, { method: 'DELETE' });
    setSaving(false);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      setFormError(data.error ?? 'מחיקת הצילום נכשלה');
      return;
    }
    setDeletedShootData(backup);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    undoTimerRef.current = setTimeout(() => { setDeletedShootData(null); setNotice(''); }, 10000);
    setNotice('הצילום נמחק');
    setForm(null);
    setConfirmingDelete(false);
    refreshAll();
  }

  async function handleUndoDelete() {
    if (!deletedShootData) return;
    const d = deletedShootData;
    setDeletedShootData(null);
    if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
    setSaving(true);
    const res = await fetch('/api/shoots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: d.clientId, shootDate: d.shootDate, startTime: d.startTime, location: d.location, notes: d.notes, galleryId: d.galleryId || null, sendConfirmation: false }),
    });
    setSaving(false);
    if (!res.ok) {
      setNotice('שחזור הצילום נכשל');
      return;
    }
    setNotice('הצילום שוחזר בהצלחה');
    setTimeout(() => setNotice(''), 3000);
    refreshAll();
  }

  const shootsByDate = new Map<string, Shoot[]>();
  for (const shoot of [...monthShoots].sort(compareShoots)) {
    const list = shootsByDate.get(shoot.shoot_date) ?? [];
    list.push(shoot);
    shootsByDate.set(shoot.shoot_date, list);
  }

  const weeks = buildMonthGrid(year, month);
  const galleryLabel = (g: GalleryOption) =>
    `${g.client_name || 'ללא שם'} · נוצרה ${new Date(g.created_at).toLocaleDateString('he-IL')}`;

  if (loading) return <p style={{ color: theme.textMuted }}>טוען...</p>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
        <div>
          <h1 style={{ fontSize: 20, margin: 0 }}>יומן צילומים</h1>
          <p style={{ color: theme.textMuted, fontSize: 13, margin: '0.25rem 0 0' }}>
            תזכורות ללקוחות וסיכום יומי נשלחים אוטומטית - אפשר לשנות את זה ב
            <Link href="/dashboard/settings" style={{ color: theme.gold }}>הגדרות</Link>.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button onClick={() => openNew(today)} style={goldButtonStyle}>
            + צילום חדש
          </button>
        </div>
      </div>

      {form && (
        <form onSubmit={handleSubmit} style={{ ...panelStyle, display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <h2 style={{ fontFamily: theme.fontSerif, fontSize: 17, margin: 0 }}>
            {form.shootId ? 'עריכת צילום' : 'צילום חדש'}
          </h2>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', gap: '1rem', fontSize: 14, flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                <input
                  type="radio"
                  checked={form.clientMode === 'existing'}
                  onChange={() => updateForm({ clientMode: 'existing' })}
                  disabled={clients.length === 0}
                />
                לקוחה קיימת
              </label>
              {!form.shootId && (
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', cursor: 'pointer' }}>
                  <input type="radio" checked={form.clientMode === 'new'} onChange={() => updateForm({ clientMode: 'new' })} />
                  לקוחה חדשה
                </label>
              )}
            </div>

            {form.clientMode === 'existing' ? (
              <select value={form.clientId} onChange={(e) => updateForm({ clientId: e.target.value })} style={inputStyle}>
                <option value="">בחרי לקוחה...</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.full_name} ({c.email})
                  </option>
                ))}
              </select>
            ) : (
              <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                <input
                  placeholder="שם הלקוחה"
                  value={form.clientName}
                  onChange={(e) => updateForm({ clientName: e.target.value })}
                  style={{ ...inputStyle, flex: 1, minWidth: 160 }}
                  required
                />
                <EmailInput
                  placeholder="email@example.com"
                  value={form.clientEmail}
                  onValueChange={(v) => updateForm({ clientEmail: v })}
                  style={{ ...inputStyle, flex: 1, minWidth: 180 }}
                  required
                />
              </div>
            )}
          </div>

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <label style={{ ...labelStyle, flex: 1, minWidth: 150 }}>
              תאריך
              <input type="date" value={form.shootDate} onChange={(e) => updateForm({ shootDate: e.target.value })} style={inputStyle} required />
            </label>
            <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
              שעת התחלה
              <input type="time" value={form.startTime} onChange={(e) => updateForm({ startTime: e.target.value })} style={inputStyle} required />
            </label>
          </div>

          <label style={labelStyle}>
            מיקום
            <input
              value={form.location}
              onChange={(e) => updateForm({ location: e.target.value })}
              placeholder="למשל: פארק הירקון, כניסה ראשית"
              maxLength={200}
              style={inputStyle}
              required
            />
          </label>

          <label style={labelStyle}>
            הערות (רק בשבילך - לא נשלחות ללקוחה)
            <textarea
              value={form.notes}
              onChange={(e) => updateForm({ notes: e.target.value })}
              rows={3}
              maxLength={2000}
              style={{ ...inputStyle, resize: 'vertical' }}
            />
          </label>

          <label style={labelStyle}>
            קישור לגלריה (אופציונלי)
            <select value={form.galleryId} onChange={(e) => updateForm({ galleryId: e.target.value })} style={inputStyle}>
              <option value="">ללא גלריה</option>
              {galleries.map((g) => (
                <option key={g.id} value={g.id}>
                  {galleryLabel(g)}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: 14, cursor: 'pointer' }}>
            <input type="checkbox" checked={form.sendEmail} onChange={(e) => updateForm({ sendEmail: e.target.checked })} />
            {form.shootId ? 'לשלוח ללקוחה מייל עם הפרטים המעודכנים' : 'לשלוח ללקוחה מייל אישור על הצילום'}
          </label>

          {formError && (
            <p style={{ background: theme.errorBg, color: theme.errorText, padding: '0.6rem 0.9rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
              {formError}
            </p>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <button type="submit" disabled={saving} style={{ ...goldButtonStyle, opacity: saving ? 0.6 : 1 }}>
              {saving ? 'שומרת...' : 'שמירה'}
            </button>
            <button type="button" onClick={() => setForm(null)} style={outlineButtonStyle}>
              ביטול
            </button>
            {form.shootId && !confirmingDelete && (
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                style={{ ...outlineButtonStyle, color: theme.errorText, borderColor: theme.errorText, marginInlineStart: 'auto' }}
              >
                מחיקה
              </button>
            )}
            {form.shootId && confirmingDelete && (
              <span style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', marginInlineStart: 'auto', fontSize: 13 }}>
                בטוחה?
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={saving}
                  style={{ ...outlineButtonStyle, color: theme.errorText, borderColor: theme.errorText, padding: '0.4rem 0.8rem' }}
                >
                  כן, למחוק
                </button>
                <button type="button" onClick={() => setConfirmingDelete(false)} style={{ ...outlineButtonStyle, padding: '0.4rem 0.8rem' }}>
                  לא
                </button>
              </span>
            )}
          </div>
        </form>
      )}

      {/* חוזה דיגיטלי לצילום (components/ShootContractPanel.tsx) - רק בעריכת צילום קיים */}
      {form?.shootId && <ShootContractPanel shootId={form.shootId} />}

      {notice && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', background: theme.panel, border: `1px solid ${theme.border}`, borderRadius: 10, padding: '0.75rem 1rem', fontSize: 14 }}>
          <span>{notice}</span>
          {deletedShootData && (
            <button onClick={handleUndoDelete} disabled={saving} style={{ ...outlineButtonStyle, padding: '0.3rem 0.7rem', fontSize: 12 }}>
              ↩ שחזור
            </button>
          )}
        </div>
      )}

      <div style={panelStyle}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', gap: '0.5rem' }}>
          <button onClick={() => shiftMonth(-1)} style={{ ...outlineButtonStyle, padding: '0.35rem 0.75rem' }} aria-label="החודש הקודם">
            →
          </button>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <span style={{ fontFamily: theme.fontSerif, fontSize: 17 }}>
              {HEBREW_MONTHS[month - 1]} {year}
            </span>
            <button onClick={goToToday} style={{ background: 'none', border: 'none', color: theme.gold, fontSize: 12, cursor: 'pointer', padding: 0 }}>
              היום
            </button>
          </div>
          <button onClick={() => shiftMonth(1)} style={{ ...outlineButtonStyle, padding: '0.35rem 0.75rem' }} aria-label="החודש הבא">
            ←
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, minmax(0, 1fr))', gap: 4 }}>
          {WEEKDAY_HEADERS.map((d) => (
            <div key={d} style={{ textAlign: 'center', fontSize: 12, color: theme.textFaint, paddingBottom: 4 }}>
              {d}
            </div>
          ))}
          {weeks.flat().map((date, i) => {
            if (!date) return <div key={`empty-${i}`} />;
            const dayShoots = shootsByDate.get(date) ?? [];
            const isToday = date === today;
            const isPast = date < today;
            return (
              <div
                key={date}
                onClick={() => !isPast && openNew(date)}
                title={isPast ? undefined : 'הוספת צילום ביום הזה'}
                style={{
                  minHeight: 72,
                  border: `1px solid ${isToday ? theme.gold : theme.border}`,
                  borderRadius: 6,
                  padding: 4,
                  background: dayShoots.length > 0 ? theme.panelInput : 'transparent',
                  opacity: isPast ? 0.55 : 1,
                  cursor: isPast ? 'default' : 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 3,
                  overflow: 'hidden',
                }}
              >
                <span style={{ fontSize: 12, color: isToday ? theme.gold : theme.textMuted, fontWeight: isToday ? 700 : 400 }}>
                  {Number(date.slice(8))}
                </span>
                {dayShoots.map((shoot) => (
                  <button
                    key={shoot.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      openEdit(shoot);
                    }}
                    title={`${formatShootTime(shoot.start_time)} ${shoot.clients?.full_name ?? ''} - ${shoot.location}`}
                    style={{
                      background: theme.gold,
                      color: theme.goldText,
                      border: 'none',
                      borderRadius: 3,
                      fontSize: 11,
                      padding: '1px 4px',
                      textAlign: 'right',
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      fontFamily: theme.fontSans,
                    }}
                  >
                    <span dir="ltr">{formatShootTime(shoot.start_time)}</span> {shoot.clients?.full_name}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
        <h2 style={{ fontFamily: theme.fontSerif, fontSize: 17, margin: '0.5rem 0 0' }}>צילומים קרובים</h2>
        {upcoming.length === 0 && (
          <p style={{ color: theme.textMuted, fontSize: 14, margin: 0 }}>
            אין צילומים קרובים ביומן. לחצי על "צילום חדש" או על יום בלוח כדי להוסיף.
          </p>
        )}
        {upcoming.map((shoot) => {
          const days = daysBetweenDateStrings(today, shoot.shoot_date);
          return (
            <div
              key={shoot.id}
              onClick={() => openEdit(shoot)}
              style={{ ...panelStyle, padding: '0.75rem 1rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap', cursor: 'pointer' }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minWidth: 0 }}>
                <span style={{ fontWeight: 700 }}>{shoot.clients?.full_name ?? 'לקוחה'}</span>
                <span style={{ fontSize: 13, color: theme.textMuted }}>
                  {formatShootDateLabel(shoot.shoot_date)} · <span dir="ltr">{formatShootTime(shoot.start_time)}</span> · 📍 {shoot.location}
                </span>
                {shoot.location.trim() && (
                  // stopPropagation - הכרטיס כולו פותח עריכה בלחיצה
                  <span style={{ fontSize: 12, display: 'flex', gap: '0.75rem' }} onClick={(e) => e.stopPropagation()}>
                    <a href={wazeUrl(shoot.location)} target="_blank" rel="noopener noreferrer" style={{ color: theme.gold }}>🧭 Waze</a>
                    <a href={googleMapsUrl(shoot.location)} target="_blank" rel="noopener noreferrer" style={{ color: theme.gold }}>🗺️ Google Maps</a>
                  </span>
                )}
                <span style={{ fontSize: 12, color: theme.textFaint, display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
                  {shoot.confirmation_sent_at && <span>✓ אישור נשלח</span>}
                  {shoot.reminder_sent_at && <span>✓ תזכורת נשלחה</span>}
                  {shoot.gallery_id && (
                    <Link
                      href={`/dashboard/galleries/${shoot.gallery_id}/edit`}
                      onClick={(e) => e.stopPropagation()}
                      style={{ color: theme.gold }}
                    >
                      לגלריה
                    </Link>
                  )}
                </span>
              </div>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 700,
                  color: days <= 1 ? theme.goldText : theme.textMuted,
                  background: days <= 1 ? theme.goldBright : 'transparent',
                  border: days <= 1 ? 'none' : `1px solid ${theme.border}`,
                  borderRadius: 999,
                  padding: '0.2rem 0.65rem',
                  whiteSpace: 'nowrap',
                }}
              >
                {daysUntilLabel(days)}
              </span>
            </div>
          );
        })}
      </div>

      <div style={{ ...panelStyle, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
        <button
          type="button"
          onClick={() => setMiniSessionsOpen((open) => !open)}
          aria-expanded={miniSessionsOpen}
          style={{ background: 'none', border: 'none', color: theme.text, cursor: 'pointer', padding: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem', width: '100%', textAlign: 'start' }}
        >
          <span style={{ fontFamily: theme.fontSerif, fontSize: 17 }}>
            מרתוני צילום (מיני-סשנים)
            {miniSessions.length > 0 && <span style={{ fontSize: 13, color: theme.textMuted }}> · {miniSessions.length} החודש</span>}
          </span>
          <span aria-hidden="true" style={{ fontSize: 14, color: theme.textMuted }}>{miniSessionsOpen ? '▲' : '▼'}</span>
        </button>

        {miniSessionsOpen && (
          <>
            {miniSessionsLink && (
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                <a href={miniSessionsLink} target="_blank" rel="noreferrer" style={{ ...outlineButtonStyle, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                  דף ההרשמה שלי למרתון
                </a>
                <button type="button" onClick={copyMiniSessionsLink} style={outlineButtonStyle}>
                  {linkCopied ? 'הועתק ✓' : '🔗 העתקת קישור ללקוחות'}
                </button>
              </div>
            )}
          <form ref={miniSessionFormRef} onSubmit={handleMiniSessionSubmit} style={{ ...panelStyle, display: 'flex', flexDirection: 'column', gap: '0.75rem', borderColor: editingMiniSessionId ? theme.gold : undefined }}>
            <h3 style={{ fontFamily: theme.fontSerif, fontSize: 16, margin: 0 }}>
              {editingMiniSessionId ? 'עריכת מרתון' : 'מרתון חדש'} <span style={{ fontSize: 12, color: theme.textMuted }}>· שבת/חג חסומים אוטומטית</span>
            </h3>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ ...labelStyle, flex: 1, minWidth: 140 }}>
                תאריך
                <input type="date" value={miniSessionForm.date} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, date: e.target.value }))} style={inputStyle} required />
              </label>
              <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
                שעת התחלה
                <input type="time" value={miniSessionForm.startTime} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, startTime: e.target.value }))} style={inputStyle} required />
              </label>
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
                כמה מיני-סשנים ביום
                <input type="number" min={1} max={60} step={1} value={miniSessionForm.sessionCount} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, sessionCount: e.target.value }))} style={inputStyle} required />
              </label>
              <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
                כמה דקות כל מיני-סשן
                <input type="number" min={5} max={180} step={5} value={miniSessionForm.durationMinutes} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, durationMinutes: e.target.value }))} style={inputStyle} required />
              </label>
            </div>

            <div style={{ fontSize: 13, color: theme.textMuted, background: theme.bg, borderRadius: 8, padding: '0.6rem 0.8rem' }}>
              {miniSessionEndTime ? (
                miniSessionPreviewSlots.length > 0 ? (
                  <>
                    המרתון יסתיים ב-<b dir="ltr">{miniSessionEndTime}</b>. השעות שהלקוחות יוכלו לבחור:
                    <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', marginTop: '0.4rem' }} dir="ltr">
                      {miniSessionPreviewSlots.map((slot) => (
                        <span key={slot} style={{ border: `1px solid ${theme.border}`, borderRadius: 999, padding: '0.1rem 0.55rem', fontSize: 12 }}>{slot}</span>
                      ))}
                    </div>
                  </>
                ) : (
                  'בתאריך הזה אי אפשר לקבוע מרתון (שבת/חג)'
                )
              ) : (
                'המרתון חייב להסתיים עד חצות - בדקי את שעת ההתחלה, המשך ומספר המיני-סשנים'
              )}
            </div>

            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
                מחיר
                <input type="number" min={0} step={10} value={miniSessionForm.price} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, price: e.target.value }))} style={inputStyle} />
              </label>
              <label style={{ ...labelStyle, flex: 1, minWidth: 120 }}>
                מקדמה
                <input type="number" min={0} step={10} value={miniSessionForm.deposit} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, deposit: e.target.value }))} style={inputStyle} />
              </label>
            </div>

            <label style={labelStyle}>
              הערות
              <textarea rows={2} value={miniSessionForm.notes} onChange={(e) => setMiniSessionForm((prev) => ({ ...prev, notes: e.target.value }))} style={{ ...inputStyle, resize: 'vertical' }} />
            </label>

            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <button type="submit" style={goldButtonStyle}>{editingMiniSessionId ? 'שמירת השינויים' : 'שמירת המרתון'}</button>
              {editingMiniSessionId && (
                <button type="button" onClick={cancelEditMiniSession} style={outlineButtonStyle}>
                  ביטול עריכה
                </button>
              )}
            </div>

            {miniSessionError && (
              <p style={{ background: theme.errorBg, color: theme.errorText, padding: '0.6rem 0.9rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
                {miniSessionError}
              </p>
            )}
            {miniSessionNotice && (
              <p style={{ background: theme.successBg, color: theme.successText, padding: '0.6rem 0.9rem', borderRadius: 8, fontSize: 13, margin: 0 }}>
                {miniSessionNotice}
              </p>
            )}
          </form>

          {miniSessions.length > 0 && (
            <div style={{ ...panelStyle, display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <h3 style={{ margin: 0, fontFamily: theme.fontSerif, fontSize: 17 }}>מרתונים החודש</h3>
              {miniSessions.map((miniSession) => {
                const bookings = miniSessionBookings[miniSession.id] ?? [];
                return (
                  <div key={miniSession.id} style={{ border: `1px solid ${theme.border}`, borderRadius: 10, padding: '0.75rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <strong>{formatShootDateLabel(miniSession.date)}</strong>
                      <span style={{ fontSize: 12, color: miniSession.is_active ? theme.successText : theme.textMuted }}>
                        {miniSession.is_active ? 'פתוח להרשמה' : 'ההרשמה סגורה'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                      <button type="button" onClick={() => startEditMiniSession(miniSession)} disabled={miniSessionBusyId === miniSession.id} style={{ ...outlineButtonStyle, padding: '0.3rem 0.7rem', fontSize: 12 }}>
                        ✎ עריכה
                      </button>
                      <button type="button" onClick={() => toggleMiniSessionActive(miniSession)} disabled={miniSessionBusyId === miniSession.id} style={{ ...outlineButtonStyle, padding: '0.3rem 0.7rem', fontSize: 12 }}>
                        {miniSession.is_active ? 'סגירת ההרשמה' : 'פתיחת ההרשמה'}
                      </button>
                      <button type="button" onClick={() => deleteMiniSession(miniSession)} disabled={miniSessionBusyId === miniSession.id} style={{ ...outlineButtonStyle, padding: '0.3rem 0.7rem', fontSize: 12, color: theme.errorText, borderColor: theme.errorText }}>
                        🗑 מחיקה
                      </button>
                    </div>
                    <span style={{ fontSize: 13, color: theme.textMuted }}>
                      <span dir="ltr">{miniSession.start_time.slice(0, 5)}</span> - <span dir="ltr">{miniSession.end_time.slice(0, 5)}</span>
                      {' · '} {miniSession.duration_minutes} דק' כל אחד
                      {' · '} {bookings.filter((b) => b.status !== 'cancelled').length} נרשמו
                    </span>
                    {(miniSession.price !== null || miniSession.deposit !== null) && (
                      <span style={{ fontSize: 12, color: theme.textMuted }}>
                        {miniSession.price !== null && `מחיר: ${miniSession.price}₪`}
                        {miniSession.price !== null && miniSession.deposit !== null && ' · '}
                        {miniSession.deposit !== null && `מקדמה: ${miniSession.deposit}₪`}
                      </span>
                    )}
                    {miniSession.notes && <span style={{ fontSize: 12, color: theme.textMuted }}>{miniSession.notes}</span>}

                    {(() => {
                      // לוח שעות מסודר: כל שעה במרתון, ומי נרשמה אליה (או "פנוי")
                      const slots = buildMiniSessionSlots(miniSession.date, miniSession.duration_minutes, miniSession.start_time, miniSession.end_time);
                      const activeBySlot = new Map(bookings.filter((b) => b.status !== 'cancelled').map((b) => [b.selected_slot, b]));
                      const cancelled = bookings.filter((b) => b.status === 'cancelled').sort((x, y) => x.selected_slot.localeCompare(y.selected_slot));
                      const extra = bookings
                        .filter((b) => b.status !== 'cancelled' && !slots.includes(b.selected_slot))
                        .sort((x, y) => x.selected_slot.localeCompare(y.selected_slot));
                      const rows = [
                        ...slots.map((slot) => ({ slot, booking: activeBySlot.get(slot) ?? null })),
                        ...extra.map((b) => ({ slot: b.selected_slot, booking: b })),
                      ];
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '0.2rem' }}>
                          {rows.map(({ slot, booking }) => (
                            <div key={slot} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start', border: `1px solid ${theme.borderLight}`, borderRadius: 8, padding: '0.4rem 0.6rem', opacity: booking ? 1 : 0.6 }}>
                              <b dir="ltr" style={{ minWidth: 44, fontSize: 14 }}>{slot}</b>
                              {booking ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', flex: 1, minWidth: 0 }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                                    <strong style={{ fontSize: 13 }}>{booking.client_name}</strong>
                                    <span style={{ fontSize: 11, color: booking.status === 'confirmed' ? theme.successText : theme.warningText }}>
                                      {booking.status === 'confirmed' ? 'אושרה' : 'ממתינה'}
                                    </span>
                                  </div>
                                  <span style={{ fontSize: 12, color: theme.textMuted }}>
                                    <span dir="ltr">{booking.phone}</span> · {booking.email}
                                  </span>
                                  {booking.notes && <span style={{ fontSize: 12, color: theme.textMuted }}>{booking.notes}</span>}
                                  {booking.status === 'pending' && (
                                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.15rem' }}>
                                      <button type="button" onClick={() => updateBookingStatus(booking.id, 'confirmed')} style={{ ...outlineButtonStyle, padding: '0.35rem 0.7rem', fontSize: 12 }}>
                                        אישור
                                      </button>
                                      <button type="button" onClick={() => updateBookingStatus(booking.id, 'cancelled')} style={{ ...outlineButtonStyle, padding: '0.35rem 0.7rem', fontSize: 12, color: theme.errorText, borderColor: theme.errorText }}>
                                        ביטול
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span style={{ fontSize: 13, color: theme.textMuted }}>פנוי</span>
                              )}
                            </div>
                          ))}
                          {cancelled.length > 0 && (
                            <span style={{ fontSize: 12, color: theme.textFaint }}>
                              בוטלו: {cancelled.map((b) => `${b.selected_slot} ${b.client_name}`).join(' · ')}
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                );
              })}
            </div>
          )}
          </>
        )}
      </div>
    </div>
  );
}
