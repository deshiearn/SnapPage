-- Chat: pin / mute a chat, message reactions
alter table chat_threads add column if not exists pin_a boolean default false;
alter table chat_threads add column if not exists pin_b boolean default false;
alter table chat_threads add column if not exists mute_a boolean default false;
alter table chat_threads add column if not exists mute_b boolean default false;
alter table chat_messages add column if not exists reacts jsonb default '{}'::jsonb;
