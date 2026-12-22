-- Kino reads filmai.in from the phone (the site refuses cloud servers); the add-on also gives the IMDb id.
ALTER TABLE "kino_title" ADD COLUMN "imdb" TEXT;
