// עזרי שרת לחוזה דיגיטלי (lib/contracts.ts) - זיהוי הצלמת המחוברת ובניית
// הקישור לחתימה. רץ עם session הצלמת (lib/supabase/server), כך שה-RLS על
// contracts/contract_templates חל בנוסף לבדיקות המפורשות בכל route.
import { randomBytes } from 'crypto';
import type { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';

export async function loadSessionPhotographer() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, photographer: null } as const;
  const { data: photographer } = await supabase
    .from('photographers')
    .select('id, business_name, logo_url')
    .eq('auth_user_id', user.id)
    .single();
  return { supabase, user, photographer: photographer ?? null } as const;
}

// 24 בתים אקראיים = 32 תווים base64url - בלתי ניתן לניחוש
export function newContractToken(): string {
  return randomBytes(24).toString('base64url');
}

export function siteUrl(req: NextRequest): string {
  return process.env.NEXT_PUBLIC_SITE_URL || req.nextUrl.origin;
}

export function contractUrl(req: NextRequest, token: string): string {
  return `${siteUrl(req)}/contract/${token}`;
}

export function isValidToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{20,64}$/.test(token);
}
