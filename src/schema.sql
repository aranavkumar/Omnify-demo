CREATE TABLE IF NOT EXISTS gs_complaints (
  id text PRIMARY KEY,
  payload jsonb NOT NULL,
  section_key text NOT NULL,
  occurred_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  decision jsonb NOT NULL,
  model_version text NOT NULL
);
CREATE INDEX IF NOT EXISTS gs_history ON gs_complaints(section_key, occurred_at);
CREATE INDEX IF NOT EXISTS gs_queue ON gs_complaints(created_at DESC);
CREATE TABLE IF NOT EXISTS gs_reviews (
  complaint_id text PRIMARY KEY REFERENCES gs_complaints(id),
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  feedback jsonb NOT NULL
);
ALTER TABLE gs_complaints ADD COLUMN IF NOT EXISTS submitted_by text;
CREATE INDEX IF NOT EXISTS gs_priority ON gs_complaints (
  (CASE WHEN decision->>'explicit_emergency'='true' THEN 0
   WHEN decision->>'action'='URGENT_HUMAN_REVIEW' THEN 1 ELSE 2 END), created_at, id);

-- Evidence for officer review. A link neither merges tickets nor declares an outage.
CREATE TABLE IF NOT EXISTS gs_cluster_members (
  group_key text NOT NULL,
  complaint_id text NOT NULL REFERENCES gs_complaints(id),
  PRIMARY KEY (group_key,complaint_id)
);
CREATE INDEX IF NOT EXISTS gs_member_lookup ON gs_cluster_members(complaint_id);
CREATE TABLE IF NOT EXISTS gs_possible_repeats (
  complaint_id text NOT NULL REFERENCES gs_complaints(id),
  prior_id text NOT NULL REFERENCES gs_complaints(id),
  PRIMARY KEY (complaint_id,prior_id),
  CHECK(complaint_id<>prior_id)
);
CREATE INDEX IF NOT EXISTS gs_prior_lookup ON gs_possible_repeats(prior_id);

-- Case operations are separate from immutable predictions and one-time reviews.
CREATE TABLE IF NOT EXISTS gs_work (
  complaint_id text PRIMARY KEY REFERENCES gs_complaints(id),
  revision integer NOT NULL,
  state jsonb NOT NULL,
  followup_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gs_work_due ON gs_work(followup_at) WHERE followup_at IS NOT NULL;
CREATE TABLE IF NOT EXISTS gs_events (
  seq bigserial PRIMARY KEY,
  complaint_id text NOT NULL REFERENCES gs_complaints(id),
  revision integer NOT NULL,
  actor text NOT NULL,
  posting text NOT NULL,
  action text NOT NULL,
  label text NOT NULL,
  note text NOT NULL,
  happened_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (complaint_id,revision)
);

CREATE OR REPLACE VIEW gs_cases AS
SELECT c.*, w.state, coalesce(w.revision,0) AS revision, w.updated_at, w.followup_at,
 coalesce(w.state->>'stage','open') AS stage, w.state->>'supervisor' AS supervisor,
 coalesce(w.state->>'owner',
    CASE WHEN c.decision->>'explicit_emergency'='true' OR coalesce(r.feedback->>'type',c.decision->>'suggested_type')='Emergency' THEN 'je'
    WHEN coalesce(r.feedback->>'office',c.decision->>'suggested_office')='Billing Group' THEN 'billing'
    WHEN coalesce(r.feedback->>'office',c.decision->>'suggested_office')='Meter Management Group' THEN 'meter'
    ELSE 'je' END) AS owner,
 coalesce(c.decision->>'action'='URGENT_HUMAN_REVIEW' OR c.decision->>'explicit_emergency'='true'
    OR coalesce(r.feedback->>'type',c.decision->>'suggested_type')='Emergency' OR w.state->>'safety' IS NOT NULL,false) AS urgent,
 coalesce(r.feedback->>'type',c.decision->>'suggested_type') AS kind,
 coalesce(c.decision->'sla'->>'status' IN ('WATCH','LIKELY_LATE'),false) AS risk
FROM gs_complaints c LEFT JOIN gs_work w ON w.complaint_id=c.id
 LEFT JOIN gs_reviews r ON r.complaint_id=c.id;
