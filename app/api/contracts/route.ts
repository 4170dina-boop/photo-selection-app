import { NextRequest, NextResponse } from 'next/server';
import { MISSING_CONTRACTS_TABLE_MESSAGE, isMissingTableError, validateContractText } from '@/lib/contracts';
import { contractUrl, loadSessionPhotographer, newContractToken } from '@/lib/contractsServer';
import { sendContractEmail } from '@/lib/email';

const LIST_COLUMNS = 'id, shoot_id, client_name, client_email, title, token, status, sent_at, viewed_at, signed_at, signer_name, created_at';

// רשימת החוזים של הצלמת (/dashboard/contracts), או של צילום אחד (?shootId=).
// לא מחזיר את הנוסח המלא ואת החתימה - רק מה שצריך לרשימה.
export async function GET(req: NextRequest) {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  let query = supabase
    .from('contracts')
    .select(LIST_COLUMNS)
    .eq('photographer_id', photographer.id)
    .order('created_at', { ascending: false })
    .limit(500);
  const shootId = req.nextUrl.searchParams.get('shootId');
  if (shootId) query = query.eq('shoot_id', shootId);

  const { data, error } = await query;
  if (error) {
    if (isMissingTableError(error)) return NextResponse.json({ contracts: [], missingTable: true, message: MISSING_CONTRACTS_TABLE_MESSAGE });
    return NextResponse.json({ error: 'טעינת החוזים נכשלה' }, { status: 500 });
  }

  const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
  return NextResponse.json({
    contracts: (data ?? []).map(({ token, ...c }) => ({ ...c, url: `${origin}/contract/${token}` })),
  });
}

// יצירת חוזה מצילום ושליחה ללקוחה. גוף: { shootId, title, body, sendEmail }.
// title/body הם הנוסח הסופי אחרי שהצלמת עברה עליו - נשמר כעותק קפוא.
export async function POST(req: NextRequest) {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  let input: { shootId?: unknown; title?: unknown; body?: unknown; sendEmail?: unknown };
  try {
    input = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  const valid = validateContractText(input.title, input.body);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  if (typeof input.shootId !== 'string') return NextResponse.json({ error: 'חסר צילום' }, { status: 400 });

  const { data: shoot } = await supabase
    .from('shoots')
    .select('id, client_id, clients(full_name, email)')
    .eq('id', input.shootId)
    .eq('photographer_id', photographer.id)
    .single();
  if (!shoot) return NextResponse.json({ error: 'צילום לא נמצא' }, { status: 404 });

  const client = (shoot as any).clients as { full_name: string; email: string } | null;
  const clientName = client?.full_name?.trim() || 'לקוחה';
  const clientEmail = client?.email?.trim() || null;
  const token = newContractToken();

  const { data: created, error } = await supabase
    .from('contracts')
    .insert({
      photographer_id: photographer.id,
      shoot_id: shoot.id,
      client_id: shoot.client_id,
      client_name: clientName,
      client_email: clientEmail,
      title: valid.title,
      body: valid.body,
      token,
      status: 'sent',
    })
    .select(LIST_COLUMNS)
    .single();

  if (error || !created) {
    if (error && isMissingTableError(error)) return NextResponse.json({ error: MISSING_CONTRACTS_TABLE_MESSAGE }, { status: 503 });
    return NextResponse.json({ error: 'יצירת החוזה נכשלה' }, { status: 500 });
  }

  const url = contractUrl(req, token);
  let emailSent = false;
  if (input.sendEmail !== false && clientEmail) {
    const result = await sendContractEmail({
      to: clientEmail,
      clientName,
      businessName: photographer.business_name ?? '',
      title: valid.title,
      signUrl: url,
      logoUrl: photographer.logo_url,
      replyTo: user.email ?? undefined,
    });
    emailSent = result.sent;
  }

  const { token: _omit, ...rest } = created as typeof created & { token: string };
  return NextResponse.json({ contract: { ...rest, url }, emailSent });
}
