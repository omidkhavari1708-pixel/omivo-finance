CREATE TABLE accounts (username TEXT PRIMARY KEY, role TEXT NOT NULL UNIQUE CHECK(role IN ('staff','employer')), salt TEXT NOT NULL, password_hash TEXT NOT NULL, name TEXT NOT NULL, department TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES accounts(username), expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE login_limits (address TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, client_id TEXT NOT NULL UNIQUE, author TEXT NOT NULL REFERENCES accounts(username), kind TEXT NOT NULL CHECK(kind IN ('deposit','expense','refund','return')), amount INTEGER NOT NULL CHECK(amount BETWEEN 1 AND 999999999999), occurred_on TEXT NOT NULL, purpose TEXT NOT NULL, merchant TEXT NOT NULL, receipt TEXT, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
