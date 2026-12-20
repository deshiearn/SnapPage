-- Video poster thumbnails (saves bandwidth: feed shows an image instead of loading the video)
alter table videos add column if not exists thumb_url text;
