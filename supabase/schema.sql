-- The one table. A miss is a topic, a kind and a week. An owner's answer also has a line.
-- Nothing here can hold a question, a reply, an address or a visitor id.
create table if not exists never_heard_rows (
  id bigint generated always as identity primary key,
  topic text not null check (topic ~ '^[a-z0-9][a-z0-9 -]{0,39}$'),
  kind text not null check (kind in ('no_answer', 'not_in_site', 'answer')),
  week text not null check (week ~ '^[0-9]{4}-W[0-9]{2}$'),
  line text check (line is null or char_length(line) <= 200)
);
alter table never_heard_rows enable row level security;
