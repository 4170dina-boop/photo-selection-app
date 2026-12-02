import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_CONTRACT_BODY,
  DEFAULT_CONTRACT_TITLE,
  MISSING_CONTRACTS_TABLE_MESSAGE,
  isMissingTableError,
  validateContractText,
} from '@/lib/contracts';
import { loadSessionPhotographer } from '@/lib/contractsServer';

// תבנית החוזה של הצלמת (/dashboard/contracts). בלי תבנית שמורה - מוחזרת
// תבנית ברירת המחדל (isDefault=true), כדי שתמיד יהיה ממה להתחיל.
export async function GET() {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  const { data, error } = await supabase
    .from('contract_templates')
    .select('title, body, updated_at')
    .eq('photographer_id', photographer.id)
    .maybeSingle();

  if (error) {
    if (isMissingTableError(error)) {
      return NextResponse.json({ title: DEFAULT_CONTRACT_TITLE, body: DEFAULT_CONTRACT_BODY, isDefault: true, missingTable: true, message: MISSING_CONTRACTS_TABLE_MESSAGE });
    }
    return NextResponse.json({ error: 'טעינת התבנית נכשלה' }, { status: 500 });
  }

  if (!data) return NextResponse.json({ title: DEFAULT_CONTRACT_TITLE, body: DEFAULT_CONTRACT_BODY, isDefault: true });
  return NextResponse.json({ title: data.title, body: data.body, updatedAt: data.updated_at, isDefault: false });
}

export async function PUT(req: NextRequest) {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  let body: { title?: unknown; body?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  const valid = validateContractText(body.title, body.body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });

  const { error } = await supabase
    .from('contract_templates')
    .upsert({ photographer_id: photographer.id, title: valid.title, body: valid.body, updated_at: new Date().toISOString() }, { onConflict: 'photographer_id' });

  if (error) {
    if (isMissingTableError(error)) return NextResponse.json({ error: MISSING_CONTRACTS_TABLE_MESSAGE }, { status: 503 });
    return NextResponse.json({ error: 'שמירת התבנית נכשלה' }, { status: 500 });
  }
  return NextResponse.json({ success: true });
}
