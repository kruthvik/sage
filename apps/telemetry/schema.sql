CREATE TABLE IF NOT EXISTS totals (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  seconds INTEGER NOT NULL CHECK (seconds >= 0),
  lessons INTEGER NOT NULL CHECK (lessons >= 0)
);
INSERT OR IGNORE INTO totals (id, seconds, lessons) VALUES (1, 0, 0);
