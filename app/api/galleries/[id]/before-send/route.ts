import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { fetchAllPages } from '@/lib/fetchAllPages';
import { hasWatermarkedThumbnail } from '@/lib/uploadPolicy';
import { stablePhotoUrl } from '@/lib/stablePhotoUrl';
import { fetchPhotoNavFields } from '@/lib/chapterQueries';
import { fetchHiddenPhotoIds } from '@/lib/hiddenQueries';
import { fetchGiftPhotos } from '@/lib/giftQueries';
import { BLUR_THRESHOLD } from '@/lib/sharpness';
import { buildBeforeSendReport, clientPhotoNumbers } from '@/lib/beforeSend';

// "🧹 לפני שליחה" (משימה 25) - דוח לצלמת: רצפים של תמונות כמעט זהות ותמונות
// שאולי מטושטשות, עם מצב ההסתרה של כל תמונה. רק הצעה - ההסתרה עצמה ב-../hidden.
// התמונות כאן הן רק אלה שהלקוחה יכולה לראות בכלל (עם סימן מים), באותו סדר
// ובאותם מספרים כמו אצלה (app/api/gallery/[id]/route.ts).
const supabaseAdmin = createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL as string,
  process.env.SUPABASE_SERVICE_ROLE_KEY as string
);

type PhotoRow = { id: string; file_path: string; thumbnail_path: string | null; original_filename: string };

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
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
    .select('id, clients(full_name)')
    .eq('id', params.id)
    .eq('photographer_id', photographer.id)
    .single();
  if (!gallery) {
    return NextResponse.json({ error: 'גלריה לא נמצאה' }, { status: 404 });
  }

  let photoRows: PhotoRow[];
  let markRows: { photo_id: string }[];
  try {
    [photoRows, markRows] = await Promise.all([
      fetchAllPages<PhotoRow>((from, to) =>
        supabaseAdmin
          .from('photos')
          .select('id, file_path, thumbnail_path, original_filename')
          .eq('gallery_id', params.id)
          .order('created_at', { ascending: true })
          .order('id', { ascending: true })
          .range(from, to)
      ),
      fetchAllPages<{ photo_id: string }>((from, to) =>
        supabaseAdmin
          .from('selections')
          .select('photo_id')
          .eq('gallery_id', params.id)
          .order('id', { ascending: true })
          .range(from, to)
      ),
    ]);
  } catch (err) {
    console.error('[before-send] טעינת התמונות נכשלה:', err);
    return NextResponse.json({ error: 'טעינת התמונות נכשלה, נסי שוב' }, { status: 500 });
  }

  const processed = photoRows.filter(hasWatermarkedThumbnail);
  const numbers = clientPhotoNumbers(processed.map((p) => p.id));

  // ציון חדות - שאילתה נפרדת ו-best-effort, כמו ב-app/api/gallery/[id]/route.ts
  const sharpnessById = new Map<string, number>();
  try {
    const rows = await fetchAllPages<{ id: string; sharpness_score: number | string | null }>((from, to) =>
      supabaseAdmin
        .from('photos')
        .select('id, sharpness_score')
        .eq('gallery_id', params.id)
        .not('sharpness_score', 'is', null)
        .order('id', { ascending: true })
        .range(from, to)
    );
    rows.forEach((r) => {
      const score = Number(r.sharpness_score);
      if (Number.isFinite(score)) sharpnessById.set(r.id, score);
    });
  } catch {
    // בכוונה שקט - בלי העמודה פשוט אין הצעות טשטוש
  }

  const [nav, hidden, gifts] = await Promise.all([
    fetchPhotoNavFields(supabaseAdmin, params.id),
    fetchHiddenPhotoIds(supabaseAdmin, params.id),
    fetchGiftPhotos(supabaseAdmin, [params.id]),
  ]);
  const markedIds = new Set(markRows.map((r) => r.photo_id));
  const giftIds = new Set(gifts.map((g) => g.id));

  const report = buildBeforeSendReport(
    processed.map((p) => ({
      id: p.id,
      number: numbers.get(p.id) ?? 0,
      sharpness: sharpnessById.get(p.id) ?? null,
      phash: nav.byPhoto.get(p.id)?.phash ?? null,
      takenAt: nav.byPhoto.get(p.id)?.takenAt ?? null,
    })),
    BLUR_THRESHOLD
  );

  const photos = processed.map((p) => ({
    id: p.id,
    number: numbers.get(p.id) ?? 0,
    thumbnailUrl: stablePhotoUrl(params.id, p.id, 'grid'),
    original_filename: p.original_filename,
    hidden: hidden.ids.has(p.id),
    // למה אי אפשר להסתיר (ראו ../hidden/route.ts)
    locked: markedIds.has(p.id) ? ('selected' as const) : giftIds.has(p.id) ? ('gift' as const) : null,
  }));

  return NextResponse.json({
    clientName: (gallery as any).clients?.full_name ?? null,
    total: processed.length,
    // false = המיגרציה לא רצה: אפשר לראות הצעות, אבל אי אפשר להסתיר
    hiddenAvailable: hidden.available,
    // false = אין עדיין חתימות דמיון (מיגרציית הפרקים לא רצה) - אין קבוצות כפולות
    similarAvailable: nav.available,
    photos,
    similarGroups: report.similarGroups,
    blurry: report.blurry,
  });
}
