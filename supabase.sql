-- Cria o sítio onde ficam guardadas as tuas tarefas. Corre isto uma vez, no SQL Editor do Supabase.
create table if not exists public.hub_docs (
  key text primary key,
  value text not null,
  updated text not null
);
-- Só o teu hub (com a chave secreta) consegue ler ou escrever aqui.
alter table public.hub_docs enable row level security;
revoke all on public.hub_docs from anon, authenticated;
grant select, insert, update on public.hub_docs to service_role;
