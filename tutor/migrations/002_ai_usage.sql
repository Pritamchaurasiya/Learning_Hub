CREATE TABLE IF NOT EXISTS tutor_ai_usage (
  day date NOT NULL,
  scope text NOT NULL CHECK (scope = 'shared' OR length(scope) = 64),
  units integer NOT NULL CHECK (units BETWEEN 1 AND 7600),
  PRIMARY KEY (day, scope)
);
DELETE FROM tutor_ai_usage WHERE day < (now() AT TIME ZONE 'UTC')::date - 2;
