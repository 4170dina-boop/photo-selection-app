import { NextRequest, NextResponse } from 'next/server';
import {
  DEFAULT_CONTRACT_BODY,
  DEFAULT_CONTRACT_TITLE,
  MISSING_CONTRACTS_TABLE_MESSAGE,
  fillContractPlaceholders,
  isMissingTableError,
} from '@/lib/contracts';
import { loadSessionPhotographer } from '@/lib/contractsServer';
import { formatShootDateLabel, formatShootTime } from '@/lib/shoots';
import { formatIsraelDate } from '@/lib/israelTime';

// טיוטת חוזה לצילום: התבנית של הצלמת עם המשתנים כבר ממולאים מפרטי הצילום,
// כדי שתוכל לעבור ולערוך לפני השליחה (components/ShootContractPanel.tsx).
// GET ?shootId=...
export async function GET(req: NextRequest) {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  const shootId = req.nextUrl.searchParams.get('shootId');
  if (!shootId) return NextResponse.json({ error: 'חסר צילום' }, { status: 400 });

  const { data: shoot } = await supabase
    .from('shoots')
    .select('id, shoot_date, start_time, location, clients(full_name, email)')
    .eq('id', shootId)
    .eq('photographer_id', photographer.id)
    .single();
  if (!shoot) return NextResponse.json({ error: 'צילום לא נמצא' }, { status: 404 });

  const { data: template, error } = await supabase
    .from('contract_templates')
    .select('title, body')
    .eq('photographer_id', photographer.id)
    .maybeSingle();
  if (error && isMissingTableError(error)) {
    return NextResponse.json({ error: MISSING_CONTRACTS_TABLE_MESSAGE, missingTable: true }, { status: 503 });
  }

  const client = (shoot as any).clients as { full_name: string; email: string } | null;
  const clientName = client?.full_name ?? '';
  const body = fillContractPlaceholders(template?.body ?? DEFAULT_CONTRACT_BODY, {
    clientName: clientName || '___',
    businessName: photographer.business_name ?? '',
    shootDate: formatShootDateLabel(shoot.shoot_date),
    shootTime: formatShootTime(shoot.start_time),
    location: shoot.location,
    today: formatIsraelDate(new Date()),
  });

  return NextResponse.json({
    title: template?.title ?? DEFAULT_CONTRACT_TITLE,
    body,
    clientName,
    clientEmail: client?.email ?? '',
    usingDefaultTemplate: !template,
  });
}
