-- The one table. A miss is a topic, a kind and a week. An owner's answer also has a line.
-- A report fills topic, kind and week. The line holds only an owner's answer: the table
-- refuses a line on any other kind of row, so a report cannot carry words.
create table if not exists never_heard_rows (
  id bigint generated always as identity primary key,
  topic text not null check (topic ~ '^[a-z0-9][a-z0-9 -]{0,39}$'),
  kind text not null check (kind in ('no_answer', 'not_in_site', 'answer')),
  week text not null check (week ~ '^[0-9]{4}-W[0-9]{2}$'),
  line text check (line is null or char_length(line) <= 200),
  constraint never_heard_rows_line_only_answer check (line is null or kind = 'answer')
);
alter table never_heard_rows enable row level security;

-- How many model calls the site has paid for each day. A date and a number, nothing else.
create table if not exists never_heard_calls (
  day date primary key,
  calls int not null
);
alter table never_heard_calls enable row level security;
-- Adds one to today's count and says true, or changes nothing and says null once the cap is reached.
create or replace function never_heard_call(cap int) returns boolean language sql set search_path = public as $$
  insert into never_heard_calls as c (day, calls) values ((now() at time zone 'utc')::date, 1)
  on conflict (day) do update set calls = c.calls + 1 where c.calls < cap
  returning true
$$;
revoke execute on function never_heard_call(int) from public, anon, authenticated;
grant execute on function never_heard_call(int) to service_role;
