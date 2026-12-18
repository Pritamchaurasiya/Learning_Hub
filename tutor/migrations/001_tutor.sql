CREATE EXTENSION IF NOT EXISTS vector;
CREATE TABLE IF NOT EXISTS tutor_documents (
 id text PRIMARY KEY, title text NOT NULL, body text NOT NULL,
 search tsvector GENERATED ALWAYS AS
 (setweight(to_tsvector('english',title),'A') || setweight(to_tsvector('english',body),'B')) STORED,
 embedding vector(384)
);
CREATE INDEX IF NOT EXISTS tutor_fts ON tutor_documents USING gin(search);
CREATE INDEX IF NOT EXISTS tutor_semantic ON tutor_documents USING hnsw(embedding vector_cosine_ops);
CREATE TABLE IF NOT EXISTS tutor_cards (
 subject text NOT NULL, lesson text REFERENCES tutor_documents(id) NOT NULL,
 revision integer NOT NULL DEFAULT 0 CHECK (revision>=0),
 ease float8 NOT NULL DEFAULT 2.5 CHECK (ease BETWEEN 1.3 AND 3),
 repetitions integer NOT NULL DEFAULT 0 CHECK (repetitions>=0),
 interval_days integer NOT NULL DEFAULT 0 CHECK (interval_days BETWEEN 0 AND 365),
 difficulty integer NOT NULL DEFAULT 1 CHECK(difficulty BETWEEN 0 AND 2),
 due_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(subject,lesson)
);
CREATE INDEX IF NOT EXISTS tutor_due ON tutor_cards(subject,due_at);
CREATE TABLE IF NOT EXISTS tutor_events (
 attempt uuid PRIMARY KEY, subject text NOT NULL, lesson text NOT NULL, revision integer NOT NULL,
 choice smallint NOT NULL CHECK(choice BETWEEN 0 AND 2), correct boolean NOT NULL,
 elapsed_ms integer NOT NULL CHECK(elapsed_ms>=0), result jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(), synced_at timestamptz,
 FOREIGN KEY(subject,lesson) REFERENCES tutor_cards(subject,lesson),
 UNIQUE(subject,lesson,revision)
);
CREATE INDEX IF NOT EXISTS tutor_pending ON tutor_events(created_at) WHERE synced_at IS NULL;
CREATE INDEX IF NOT EXISTS tutor_recent ON tutor_events(subject,created_at DESC);
CREATE TABLE IF NOT EXISTS tutor_days (
 subject text NOT NULL, day date NOT NULL, correct integer NOT NULL CHECK(correct>=0),
 answered integer NOT NULL CHECK(answered>=correct), PRIMARY KEY(subject,day)
);
CREATE TABLE IF NOT EXISTS tutor_tickets (id uuid PRIMARY KEY, expires_at timestamptz NOT NULL);
CREATE INDEX IF NOT EXISTS tutor_expiry ON tutor_tickets(expires_at);
