import { DatabaseSync, backup, type StatementSync } from "node:sqlite";

/** Small synchronous SQLite adapter with nested, rollback-safe transactions. */
export default class Database extends DatabaseSync {
  private depth = 0;
  prepare(sql: string): StatementSync {
    const statement = super.prepare(sql);
    statement.setAllowUnknownNamedParameters(true);
    return statement;
  }
  pragma(sql: string, options?: { simple?: boolean }): any {
    const rows = this.prepare(`PRAGMA ${sql}`).all();
    return options?.simple ? Object.values(rows[0] ?? {})[0] : rows;
  }
  transaction<T>(action: () => T): () => T {
    return () => {
      const level = this.depth;
      const point = `dashp_${level}`;
      this.exec(level ? `SAVEPOINT ${point}` : "BEGIN IMMEDIATE");
      this.depth++;
      try {
        const result = action();
        this.exec(level ? `RELEASE SAVEPOINT ${point}` : "COMMIT");
        return result;
      } catch (error) {
        this.exec(level ? `ROLLBACK TO SAVEPOINT ${point}` : "ROLLBACK");
        if (level) this.exec(`RELEASE SAVEPOINT ${point}`);
        throw error;
      } finally {
        this.depth--;
      }
    };
  }
  backup(filename: string) {
    return backup(this, filename);
  }
}
