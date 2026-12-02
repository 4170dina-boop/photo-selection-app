import { NextRequest, NextResponse } from 'next/server';
import { loadSessionPhotographer } from '@/lib/contractsServer';
import { sendContractEmail } from '@/lib/email';

// פעולות על חוזה קיים של הצלמת. גוף: { action: 'cancel' | 'resend' }.
// חוזה חתום לא ניתן לביטול - הוא תיעוד של הסכמה שכבר ניתנה.
export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const { supabase, user, photographer } = await loadSessionPhotographer();
  if (!user) return NextResponse.json({ error: 'לא מחוברת' }, { status: 401 });
  if (!photographer) return NextResponse.json({ error: 'לא נמצא פרופיל צלם' }, { status: 404 });

  let input: { action?: unknown };
  try {
    input = await req.json();
  } catch {
    return NextResponse.json({ error: 'גוף בקשה לא תקין' }, { status: 400 });
  }

  const { data: contract } = await supabase
    .from('contracts')
    .select('id, status, token, title, client_name, client_email')
    .eq('id', params.id)
    .eq('photographer_id', photographer.id)
    .single();
  if (!contract) return NextResponse.json({ error: 'חוזה לא נמצא' }, { status: 404 });

  if (contract.status !== 'sent') {
    return NextResponse.json({ error: contract.status === 'signed' ? 'החוזה כבר נחתם' : 'החוזה בוטל' }, { status: 409 });
  }

  if (input.action === 'cancel') {
    const { data: updated, error } = await supabase
      .from('contracts')
      .update({ status: 'cancelled' })
      .eq('id', contract.id)
      .eq('status', 'sent')
      .select('id');
    if (error) return NextResponse.json({ error: 'ביטול החוזה נכשל' }, { status: 500 });
    // הלקוחה חתמה בין הבדיקה לעדכון - שום שורה לא עודכנה
    if (!updated || updated.length === 0) return NextResponse.json({ error: 'החוזה כבר נחתם' }, { status: 409 });
    return NextResponse.json({ status: 'cancelled' });
  }

  if (input.action === 'resend') {
    if (!contract.client_email) return NextResponse.json({ error: 'אין כתובת מייל ללקוחה' }, { status: 400 });
    const origin = process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
    const result = await sendContractEmail({
      to: contract.client_email,
      clientName: contract.client_name,
      businessName: photographer.business_name ?? '',
      title: contract.title,
      signUrl: `${origin}/contract/${contract.token}`,
      logoUrl: photographer.logo_url,
      replyTo: user.email ?? undefined,
    });
    if (!result.sent) return NextResponse.json({ error: 'שליחת המייל נכשלה' }, { status: 502 });
    await supabase.from('contracts').update({ sent_at: new Date().toISOString() }).eq('id', contract.id);
    return NextResponse.json({ emailSent: true });
  }

  return NextResponse.json({ error: 'פעולה לא מוכרת' }, { status: 400 });
}
