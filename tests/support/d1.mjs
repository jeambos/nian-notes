import { readFile } from 'node:fs/promises';

// Mirrors D1 query results and transactional batches over an isolated SQLite database.
export async function createTestDb() {
  const { DatabaseSync } = await import('node:sqlite');
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(await readFile(new URL('../../schema.sql', import.meta.url), 'utf8'));

  function statement(sql, values = []) {
    function execute(query) {
      const stmt = sqlite.prepare(sql);
      // D1 uses positional binds for both ? and SQLite's ?1 syntax.
      const numbered = /\?\d+/.test(sql);
      const args = numbered ? [Object.fromEntries(values.map((v, i) => [String(i + 1), v]))] : values;
      if (query || stmt.columns().length) {
        const results = stmt.all(...args).map(row => ({ ...row }));
        return { success: true, results };
      }
      const result = stmt.run(...args);
      return { success: true, results: [], meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
    }
    return {
      bind: (...args) => statement(sql, args),
      execute: () => execute(false),
      run: async () => execute(false),
      all: async () => execute(true),
      first: async (key) => {
        const row = execute(true).results[0];
        return key ? row?.[key] ?? null : row ?? null;
      },
    };
  }
  const db = {
    prepare: statement,
    async batch(statements) {
      sqlite.exec('BEGIN');
      try {
        const result = statements.map(s => s.execute());
        sqlite.exec('COMMIT');
        return result;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    },
  };
  return { db, sqlite };
}
