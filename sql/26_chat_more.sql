-- Chat: reply, edit and delete messages
alter table chat_messages add column if not exists reply_to bigint;
alter table chat_messages add column if not exists edited boolean default false;
alter table chat_messages add column if not exists deleted boolean default false;
