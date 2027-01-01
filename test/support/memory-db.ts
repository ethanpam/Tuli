// Loaded before the tests and docs scripts so they never touch a real database.
// Set here because `VAR=value command` in package.json doesn't work on Windows.
process.env.DATABASE_PATH = ":memory:";
