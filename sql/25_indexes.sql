-- Speed-up indexes (safe to run more than once). Run in Supabase → SQL Editor.
create index if not exists posts_created_idx        on posts (created_at desc);
create index if not exists posts_author_created_idx on posts (author_id, created_at desc);
create index if not exists videos_created_idx       on videos (created_at desc);
create index if not exists videos_author_created_idx on videos (author_id, created_at desc);
create index if not exists comments_post_idx        on comments (post_id, created_at);
create index if not exists comments_parent_idx      on comments (parent_id) where parent_id is not null;
create index if not exists notifications_user_idx   on notifications (user_id, created_at desc);
create index if not exists notifications_unread_idx on notifications (user_id) where is_read = false;
create index if not exists follows_follower_idx     on follows (follower_id);
create index if not exists follows_following_idx    on follows (following_id);
create index if not exists stories_created_idx      on stories (created_at desc);
create index if not exists chat_messages_thread_idx on chat_messages (thread_id, id desc);
create index if not exists chat_threads_a_idx       on chat_threads (user_a, last_at desc);
create index if not exists chat_threads_b_idx       on chat_threads (user_b, last_at desc);
create index if not exists users_last_active_idx    on users (last_active_date desc);
