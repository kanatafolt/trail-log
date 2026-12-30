ALTER TABLE sections ADD COLUMN position INTEGER;
CREATE INDEX IF NOT EXISTS post_group ON posts(coalesce(thread,id),id);
