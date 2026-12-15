-- Lista želja: a user can share the watchlist by a link with an unguessable code.
-- wishlist_token NULL = not shared (the list stays private).
ALTER TABLE users
  ADD COLUMN wishlist_token text,
  ADD COLUMN wishlist_show_name boolean NOT NULL DEFAULT true;
CREATE UNIQUE INDEX users_wishlist_token_idx ON users (wishlist_token) WHERE wishlist_token IS NOT NULL;
