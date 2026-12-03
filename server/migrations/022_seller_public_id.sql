-- A public, random handle for each user, so "all ads of this seller" can be linked without
-- ever giving the web app a user id.
ALTER TABLE users ADD COLUMN IF NOT EXISTS public_id text;
UPDATE users SET public_id = substr(md5(random()::text || id::text || clock_timestamp()::text), 1, 12) WHERE public_id IS NULL;
ALTER TABLE users ALTER COLUMN public_id SET DEFAULT substr(md5(random()::text || clock_timestamp()::text), 1, 12);
ALTER TABLE users ALTER COLUMN public_id SET NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS users_public_id ON users (public_id);
