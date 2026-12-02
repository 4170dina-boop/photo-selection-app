import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { isValidToken } from '@/lib/contractsServer';

// הצד של הלקוחה: טעינת חוזה לפי ה-token האקראי מהקישור (app/contract/[token]).
// בלי התחברות - ה-token הוא ההרשאה. service_role בצד שרת בלבד, ומוחזרים רק
// השדות שהלקוחה צריכה (לא IP/דפדפן/מזהים פנימיים).
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string);

export async function GET(req: NextRequest, { params }: { params: { token: string } }) {
  if (!isValidToken(params.token)) return NextResponse.json({ error: 'קישור לא תקין' }, { status: 404 });

  const { data: contract } = await supabaseAdmin
    .from('contracts')
    .select('id, photographer_id, title, body, client_name, status, viewed_at, signed_at, signer_name, signature_data')
    .eq('token', params.token)
    .maybeSingle();
  if (!contract) return NextResponse.json({ error: 'החוזה לא נמצא' }, { status: 404 });

  const { data: photographer } = await supabaseAdmin
    .from('photographers')
    .select('business_name, logo_url')
    .eq('id', contract.photographer_id)
    .maybeSingle();

  // צפייה ראשונה - כדי שהצלמת תראה "נפתח" ברשימה. best-effort.
  // ?preview=1 מגיע מכפתור "👁 צפייה" בדשבורד - צפייה של הצלמת לא נחשבת "נפתח".
  const preview = req.nextUrl.searchParams.get('preview') === '1';
  if (!preview && !contract.viewed_at && contract.status === 'sent') {
    await supabaseAdmin.from('contracts').update({ viewed_at: new Date().toISOString() }).eq('id', contract.id).is('viewed_at', null);
  }

  const signed = contract.status === 'signed';
  return NextResponse.json({
    title: contract.title,
    body: contract.status === 'cancelled' ? '' : contract.body,
    clientName: contract.client_name,
    status: contract.status,
    businessName: photographer?.business_name ?? '',
    logoUrl: photographer?.logo_url ?? null,
    signedAt: signed ? contract.signed_at : null,
    signerName: signed ? contract.signer_name : null,
    signature: signed ? contract.signature_data : null,
  });
}
