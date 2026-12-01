import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { isValidDateString } from '@/lib/readyBy';
import { fetchReadyBy, saveReadyBy } from '@/lib/readyByStore';

// "מוכן עד" לגלריה אחת (lib/readyBy.ts), לצלמת המחוברת בלבד - צפייה, קביעה
// ידנית או מחיקה מדף עריכת הגלריה (components/ReadyBySection.tsx).
// הבעלות נבדקת עם session הצלם (אותו דפוס כמו toggle-paid), ורק אחריה ניגשים
// ל-app_settings עם מפתח השרת (lib/readyByStore.ts).
async function loadOwnedGalleryId(galleryId: string): Promise<{ id: string } | NextResponse> {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });

  const { data: photographer } = await supabase.from('photographers').select('id').eq('auth_user_id', user.id).single();
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  const { data: gallery } = await supabase
    .from('galleries')
    .select('id')
    .eq('id', galleryId)
    .eq('photographer_id', photographer.id)
    .single();
  if (!gallery) return NextResponse.json({ error: 'גלריה לא נמצאה' }, { status: 404 });
  return gallery;
}

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const owned = await loadOwnedGalleryId(params.id);
  if (owned instanceof NextResponse) return owned;
  try {
    return NextResponse.json({ readyBy: await fetchReadyBy(owned.id) });
  } catch {
    return NextResponse.json({ readyBy: null });
  }
}

// גוף: { date: 'YYYY-MM-DD' } לקביעה ידנית, או { date: null } למחיקה
export async function PUT(req: NextRequest, { params }: { params: { id: string } }) {
  const owned = await loadOwnedGalleryId(params.id);
  if (owned instanceof NextResponse) return owned;

  let body: { date?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  if (body.date !== null && !isValidDateString(body.date)) {
    return NextResponse.json({ error: 'תאריך לא תקין' }, { status: 400 });
  }

  const value = body.date === null ? null : { date: body.date as string, manual: true };
  try {
    await saveReadyBy(owned.id, value);
  } catch {
    return NextResponse.json({ error: 'שמירת התאריך נכשלה' }, { status: 500 });
  }
  return NextResponse.json({ readyBy: value });
}
