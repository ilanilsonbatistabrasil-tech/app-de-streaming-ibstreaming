-- IBSTREAMING: fonte alternativa opcional para canais ao vivo.
-- A coluna é aditiva e não altera nem substitui as URLs atuais.
alter table public.channels
  add column if not exists backup_stream_url text;

comment on column public.channels.backup_stream_url is
  'Fonte alternativa autorizada, opcional; usada pelo player após falhas da fonte principal.';
