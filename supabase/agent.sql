-- SaveMind: analysis by a scheduled task on your own Claude plan.
-- Run once in the Supabase dashboard (SQL Editor > New query > paste > Run), after schema.sql.
-- Safe to run again.
--
-- How it works: in "My Claude plan" mode the app saves a link with status agent_wait and the page
-- text it read (data.agent_input). A scheduled Claude task, holding a per-user agent key, calls
-- agent_pending() to read those links and agent_submit() to write each analysis back
-- (data.agent_output, status agent_done). The device that saved the link validates and applies it.
--
-- The agent key is sent in the x-agent-token header. Only its SHA-256 hash is stored. It can read
-- and answer only its owner's links that are waiting for analysis; it cannot see anything else.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.agent_tokens (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  token_hash text not null,
  created_at timestamptz not null default now()
);
alter table public.agent_tokens enable row level security;
-- No policies on purpose: only the functions below (security definer) touch this table.
revoke all on table public.agent_tokens from anon, authenticated;

-- Called by the signed-in app. Makes a new key, replacing any earlier one, and returns it once.
create or replace function public.create_agent_token() returns text
language plpgsql security definer set search_path = public, extensions as $$
declare
  t text;
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  t := 'smk_' || encode(gen_random_bytes(24), 'hex');
  insert into public.agent_tokens (user_id, token_hash)
  values (auth.uid(), encode(digest(t, 'sha256'), 'hex'))
  on conflict (user_id) do update set token_hash = excluded.token_hash, created_at = now();
  return t;
end;
$$;

-- Called by the signed-in app to switch the agent off.
create or replace function public.revoke_agent_token() returns void
language sql security definer set search_path = public as $$
  delete from public.agent_tokens where user_id = auth.uid();
$$;

-- The owner of the agent key in this request's x-agent-token header, or null.
create or replace function public.agent_user() returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select user_id from public.agent_tokens
  where token_hash = encode(digest(coalesce(current_setting('request.headers', true)::json->>'x-agent-token', ''), 'sha256'), 'hex');
$$;

-- Links waiting for analysis, oldest first, at most 20: [{id, input}].
create or replace function public.agent_pending() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  u uuid := public.agent_user();
begin
  if u is null then
    raise exception 'invalid agent key' using errcode = '28000';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'input', s.data->>'agent_input') order by s.updated_at)
    from (
      select id, data, updated_at from public.items
      where user_id = u and kind = 'link' and not deleted
        and data->>'status' = 'agent_wait' and coalesce(data->>'agent_input', '') <> ''
      order by updated_at
      limit 20
    ) s
  ), '[]'::jsonb);
end;
$$;

-- Stores one analysis, for a link waiting for analysis or just saved (a Claude chat can analyze a link it
-- saved right away). Returns false when the link is gone or already analyzed.
create or replace function public.agent_submit(item_id text, analysis jsonb) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  u uuid := public.agent_user();
begin
  if u is null then
    raise exception 'invalid agent key' using errcode = '28000';
  end if;
  if jsonb_typeof(analysis) <> 'object' or length(analysis::text) > 20000 then
    raise exception 'analysis must be a JSON object under 20000 characters';
  end if;
  update public.items
     set data = data || jsonb_build_object('agent_output', analysis, 'status', 'agent_done')
                || case when coalesce(data->>'source_level', '') <> '' then '{}'::jsonb
                        else jsonb_build_object('source_level',
                               case when analysis->>'content_sufficient' = 'false' then 'PARTIAL' else 'FULL' end) end,
         updated_at = greatest(updated_at + 1, (extract(epoch from clock_timestamp()) * 1000)::bigint)
   where id = item_id and user_id = u and kind = 'link' and not deleted
     and data->>'status' in ('agent_wait', 'queued');
  return found;
end;
$$;

-- Saves a new link for the key's owner, as if shared from the app. The user's devices pick it up on
-- their next sync, read the page and hand it to the scheduled task like any other link.
create or replace function public.agent_add_link(url text, shared_text text default null) returns text
language plpgsql security definer set search_path = public as $$
declare
  u uuid := public.agent_user();
  new_id text := gen_random_uuid()::text;
  now_ms bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
begin
  if u is null then
    raise exception 'invalid agent key' using errcode = '28000';
  end if;
  if url is null or url !~* '^https?://[^ ]+$' or length(url) > 2000 then
    raise exception 'url must start with http:// or https://';
  end if;
  insert into public.items (id, user_id, kind, data, deleted, updated_at)
  values (new_id, u, 'link', jsonb_build_object(
    'url', url, 'shared_text', nullif(left(coalesce(shared_text, ''), 4000), ''), 'source_app', 'Claude',
    'saved_at', now_ms, 'status', 'queued', 'tags', '[]'::jsonb, 'steps', '[]'::jsonb,
    'countries', '[]'::jsonb, 'ref_links', '[]'::jsonb), false, now_ms);
  return new_id;
end;
$$;

revoke execute on function public.agent_user() from anon, authenticated, public;
revoke execute on function public.create_agent_token() from anon, public;
revoke execute on function public.revoke_agent_token() from anon, public;
grant execute on function public.create_agent_token() to authenticated;
grant execute on function public.revoke_agent_token() to authenticated;
-- The scheduled task calls these with only the publishable key plus its agent key header.
grant execute on function public.agent_pending() to anon, authenticated;
grant execute on function public.agent_submit(text, jsonb) to anon, authenticated;
grant execute on function public.agent_add_link(text, text) to anon, authenticated;
