-- RAG chunk storage (pgvector). Keep VECTOR(n) in sync with QUIRE_EMBED_DIM.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS rag_session (
  id          UUID PRIMARY KEY,
  user_id     UUID NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS rag_chunk (
  id              BIGSERIAL PRIMARY KEY,
  session_id      UUID NOT NULL REFERENCES rag_session(id) ON DELETE CASCADE,
  doc_id          UUID NOT NULL,
  page_start      INT  NOT NULL,
  page_end        INT  NOT NULL,
  heading_path    TEXT,
  content         TEXT NOT NULL,
  tsv             TSVECTOR GENERATED ALWAYS AS (to_tsvector('simple', coalesce(heading_path, '') || ' ' || content)) STORED,
  embedding       VECTOR(768) NOT NULL,
  injection_score REAL NOT NULL DEFAULT 0,
  expires_at      TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS rag_chunk_embedding_hnsw ON rag_chunk USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS rag_chunk_tsv_gin ON rag_chunk USING gin (tsv);
CREATE INDEX IF NOT EXISTS rag_chunk_session ON rag_chunk (session_id);
CREATE INDEX IF NOT EXISTS rag_chunk_expires ON rag_chunk (expires_at);
