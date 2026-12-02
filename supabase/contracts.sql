-- ===== מיגרציה: חוזה דיגיטלי =====
-- להריץ פעם אחת ב-Supabase: SQL Editor -> New query -> להדביק את כל הקובץ -> Run.
-- בטוח להריץ שוב (if not exists).
--
-- contract_templates - תבנית חוזה אחת לכל צלמת (/dashboard/contracts).
-- contracts - חוזה שנשלח ללקוחה (בדרך כלל מצילום ביומן). body הוא עותק קפוא של
-- הנוסח כפי שנשלח; אחרי החתימה נשמרים גם השם, החתימה (תמונת PNG כ-data URL),
-- הזמן, IP, הדפדפן ו-SHA-256 של הנוסח - תיעוד של מה בדיוק נחתם.
-- הלקוחה ניגשת רק דרך token אקראי, דרך השרת (service_role) - אין לה גישה ישירה.

create table if not exists contract_templates (
  photographer_id uuid primary key references photographers(id) on delete cascade,
  title text not null default 'הסכם צילום',
  body text not null,
  updated_at timestamptz default now()
);
alter table contract_templates enable row level security;
drop policy if exists "photographers manage own contract template" on contract_templates;
create policy "photographers manage own contract template" on contract_templates
  for all using (photographer_id in (select id from photographers where auth_user_id = auth.uid()))
  with check (photographer_id in (select id from photographers where auth_user_id = auth.uid()));

create table if not exists contracts (
  id uuid primary key default uuid_generate_v4(),
  photographer_id uuid references photographers(id) on delete cascade not null,
  shoot_id uuid references shoots(id) on delete set null,
  client_id uuid references clients(id) on delete set null,
  client_name text not null,
  client_email text,
  title text not null,
  body text not null,
  token text not null unique,
  status text not null default 'sent' check (status in ('sent', 'signed', 'cancelled')),
  sent_at timestamptz default now(),
  viewed_at timestamptz,
  signed_at timestamptz,
  signer_name text,
  signature_data text,
  signer_ip text,
  signer_user_agent text,
  body_sha256 text,
  created_at timestamptz default now()
);
create index if not exists idx_contracts_photographer on contracts(photographer_id, created_at desc);
create index if not exists idx_contracts_shoot on contracts(shoot_id);
create index if not exists idx_contracts_client on contracts(client_id);
alter table contracts enable row level security;
drop policy if exists "photographers see own contracts" on contracts;
create policy "photographers see own contracts" on contracts
  for all using (photographer_id in (select id from photographers where auth_user_id = auth.uid()))
  with check (photographer_id in (select id from photographers where auth_user_id = auth.uid()));

notify pgrst, 'reload schema';
-- ===== סוף מיגרציה: חוזה דיגיטלי =====
