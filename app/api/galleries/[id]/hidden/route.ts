import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { isMissingColumnError } from '@/lib/gender';
import { fetchGiftPhotos } from '@/lib/giftQueries';
import { fetchAllPages } from '@/lib/fetchAllPages';

// "🙈 הסתרה מהלקוחה" (photos.hidden_from_client, משימה 25) - הצלמת מסתירה או
// מחזירה תמונה אחת או כמה ("להשאיר רק את החדה", "הסתרת כולן"). רק עם session
// הצלמת, אותו דפוס כמו ../photos/[photoId]/pick/route.ts.
//
// לא מסתירים (ומחזירים ב-skipped):
// - תמונה שמישהו בגלריה כבר סימן (נבחר/אולי) - אחרת הבחירה והחיוב היו כוללים
//   תמונה שהלקוחה כבר לא רואה. קודם מבטלים את הסימון, או משאירים אותה.
// - תמונת מתנה - היא כלולה אוטומטית במסירה, הסתרה שלה הייתה מבלבלת.
// החזרה (hidden=false) תמיד מותרת.
const supabaseAdmin = createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL as string,
  process.env.SUPABASE_SERVICE_ROLE_KEY as string
);

const MAX_PHOTOS_PER_REQUEST = 2000;
const UPDATE_CHUNK = 200;

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  }

  const { data: photographer } = await supabase
    .from('photographers')
    .select('id')
    .eq('auth_user_id', user.id)
    .single();
  if (!photographer) {
    return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });
  }

  const { data: gallery } = await supabase
    .from('galleries')
    .select('id')
    .eq('id', params.id)
    .eq('photographer_id', photographer.id)
    .single();
  if (!gallery) {
    return NextResponse.json({ error: 'גלריה לא נמצאה' }, { status: 404 });
  }

  let body: { photoIds?: unknown; hidden?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  if (typeof body.hidden !== 'boolean' || !Array.isArray(body.photoIds)) {
    return NextResponse.json({ error: 'חסרים פרטים' }, { status: 400 });
  }
  const photoIds = Array.from(
    new Set(body.photoIds.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 64))
  );
  if (photoIds.length === 0) {
    return NextResponse.json({ error: 'לא נבחרו תמונות' }, { status: 400 });
  }
  if (photoIds.length > MAX_PHOTOS_PER_REQUEST) {
    return NextResponse.json({ error: 'יותר מדי תמונות בבקשה אחת' }, { status: 400 });
  }

  const skipped: { id: string; reason: 'selected' | 'gift' }[] = [];
  let toUpdate = photoIds;

  if (body.hidden) {
    let markedIds: Set<string>;
    try {
      const rows = await fetchAllPages<{ photo_id: string }>((from, to) =>
        supabaseAdmin
          .from('selections')
          .select('photo_id')
          .eq('gallery_id', params.id)
          .order('id', { ascending: true })
          .range(from, to)
      );
      markedIds = new Set(rows.map((r) => r.photo_id));
    } catch (err) {
      console.error('[hidden] טעינת הסימונים נכשלה:', err);
      return NextResponse.json({ error: 'ההסתרה נכשלה, נסי שוב' }, { status: 500 });
    }
    const giftIds = new Set((await fetchGiftPhotos(supabaseAdmin, [params.id])).map((g) => g.id));

    toUpdate = photoIds.filter((id) => {
      if (markedIds.has(id)) {
        skipped.push({ id, reason: 'selected' });
        return false;
      }
      if (giftIds.has(id)) {
        skipped.push({ id, reason: 'gift' });
        return false;
      }
      return true;
    });
  }

  const updated: string[] = [];
  for (let i = 0; i < toUpdate.length; i += UPDATE_CHUNK) {
    const chunk = toUpdate.slice(i, i + UPDATE_CHUNK);
    const { data, error } = await supabase
      .from('photos')
      .update({ hidden_from_client: body.hidden })
      .eq('gallery_id', params.id)
      .in('id', chunk)
      .select('id');
    if (error) {
      if (isMissingColumnError(error)) {
        return NextResponse.json({ error: 'צריך להריץ קודם את ה-SQL של "הסתרת תמונות" ב-Supabase' }, { status: 409 });
      }
      console.error('[hidden] העדכון נכשל:', error);
      return NextResponse.json({ error: 'שמירת ההסתרה נכשלה', updated }, { status: 500 });
    }
    (data ?? []).forEach((row) => updated.push(row.id));
  }

  // מרוץ: הלקוחה סימנה תמונה בדיוק בין הבדיקה למעלה לבין העדכון. route הבחירה
  // בודק "מוסתרת?" לפני הכתיבה, אז אחרי העדכון בודקים שוב, ומחזירים לגלוי כל
  // תמונה שבכל זאת סומנה - כדי שלא תהיה תמונה מוסתרת שנספרת בחיוב.
  if (body.hidden && updated.length > 0) {
    const racedIds = new Set<string>();
    for (let i = 0; i < updated.length; i += UPDATE_CHUNK) {
      const { data: raced } = await supabaseAdmin
        .from('selections')
        .select('photo_id')
        .eq('gallery_id', params.id)
        .in('photo_id', updated.slice(i, i + UPDATE_CHUNK));
      (raced ?? []).forEach((r) => racedIds.add(r.photo_id));
    }
    if (racedIds.size > 0) {
      await supabase
        .from('photos')
        .update({ hidden_from_client: false })
        .eq('gallery_id', params.id)
        .in('id', Array.from(racedIds));
      racedIds.forEach((id) => skipped.push({ id, reason: 'selected' }));
      const stillHidden = updated.filter((id) => !racedIds.has(id));
      updated.length = 0;
      updated.push(...stillHidden);
    }
  }

  return NextResponse.json({ success: true, hidden: body.hidden, updated, skipped });
}
