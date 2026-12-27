-- Length in minutes: the whole film, or one episode of a series. Filled by the phone (filmai.in's runtime) or by an assistant.
ALTER TABLE "kino_title" ADD COLUMN "minutes" INTEGER;
