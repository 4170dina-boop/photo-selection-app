import { NextRequest, NextResponse } from 'next/server';
import { createHash } from 'crypto';
import { createClient } from '@supabase/supabase-js';
import { validateSignature } from '@/lib/contracts';
import { signatureHasInk } from '@/lib/signatureInk';
import { isValidToken, siteUrl } from '@/lib/contractsServer';
import { sendContractSignedEmail } from '@/lib/email';

// חתימת הלקוחה על החוזה. גוף: { signerName, signature (PNG data URL), agreed: true }.
// החתימה נשמרת רק אם החוזה עדיין 'sent' (UPDATE מותנה - שתי לחיצות מקבילות
// לא יחתמו פעמיים), יחד עם הזמן, IP, הדפדפן ו-SHA-256 של הנוסח שנחתם.
const supabaseAdmin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.SUPABASE_SERVICE_ROLE_KEY as string);

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  if (!isValidToken(params.token)) return NextResponse.json({ error: 'קישור לא תקין' }, { status: 404 });

  let input: { signerName?: unknown; signature?: unknown; agreed?: unknown };
  try {
    input = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  const valid = validateSignature(input);
  if (!valid.ok) return NextResponse.json({ error: valid.error }, { status: 400 });
  if (!(await signatureHasInk(valid.signature))) return NextResponse.json({ error: 'יש לחתום בתיבת החתימה' }, { status: 400 });

  const { data: contract } = await supabaseAdmin
    .from('contracts')
    .select('id, photographer_id, title, body, client_name, client_email, status')
    .eq('token', params.token)
    .maybeSingle();
  if (!contract) return NextResponse.json({ error: 'החוזה לא נמצא' }, { status: 404 });
  if (contract.status === 'signed') return NextResponse.json({ error: 'החוזה כבר נחתם' }, { status: 409 });
  if (contract.status !== 'sent') return NextResponse.json({ error: 'החוזה בוטל ע״י הצלמת' }, { status: 410 });

  const now = new Date();
  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || req.headers.get('x-real-ip') || null;
  const { data: updated, error } = await supabaseAdmin
    .from('contracts')
    .update({
      status: 'signed',
      signed_at: now.toISOString(),
      signer_name: valid.signerName,
      signature_data: valid.signature,
      signer_ip: ip,
      signer_user_agent: (req.headers.get('user-agent') ?? '').slice(0, 400) || null,
      body_sha256: createHash('sha256').update(`${contract.title}\n\n${contract.body}`, 'utf8').digest('hex'),
    })
    .eq('id', contract.id)
    .eq('status', 'sent')
    .select('id');

  if (error) return NextResponse.json({ error: 'שמירת החתימה נכשלה, נסי שוב' }, { status: 500 });
  if (!updated || updated.length === 0) return NextResponse.json({ error: 'החוזה כבר נחתם' }, { status: 409 });

  // מיילי אישור - best-effort, החתימה כבר נשמרה
  try {
    const { data: photographer } = await supabaseAdmin
      .from('photographers')
      .select('auth_user_id, business_name, logo_url')
      .eq('id', contract.photographer_id)
      .maybeSingle();
    let photographerEmail: string | undefined;
    if (photographer?.auth_user_id) {
      const { data: authUser } = await supabaseAdmin.auth.admin.getUserById(photographer.auth_user_id);
      photographerEmail = authUser?.user?.email ?? undefined;
    }
    const signedAtText = now.toLocaleString('he-IL', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' });
    const viewUrl = `${siteUrl(req)}/contract/${params.token}`;
    const common = {
      clientName: contract.client_name,
      signerName: valid.signerName,
      businessName: photographer?.business_name ?? '',
      title: contract.title,
      signedAtText,
      viewUrl,
      logoUrl: photographer?.logo_url ?? null,
    };
    if (photographerEmail) await sendContractSignedEmail({ ...common, to: photographerEmail, recipient: 'photographer' });
    if (contract.client_email) await sendContractSignedEmail({ ...common, to: contract.client_email, recipient: 'client', replyTo: photographerEmail });
  } catch (err) {
    console.error('[contract sign] שליחת מייל אישור נכשלה:', err);
  }

  return NextResponse.json({ success: true, signedAt: now.toISOString() });
}
