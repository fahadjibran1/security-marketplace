/**
 * For in-memory test doubles only. Services read the demonstration designation (Migration 78) through their
 * repository's query runner (`repo.manager.query`), which a real TypeORM repository always has. A hand-made fake has
 * none, and the designation code deliberately fails closed without one. This gives a fake the runner of a database in
 * which every company and every Guard is genuine (the columns at their migration defaults), so specs written before
 * Migration 78 keep testing exactly the genuine behaviour they were written for.
 */
export const genuineDesignationQuery = async (sql: string): Promise<unknown[]> => {
  if (/FROM "company_guards"/.test(sql)) return [];
  return [{ id: 0, isDemo: false, demoCompanyId: null }];
};

/** Adds (or completes) `manager.query` on a fake repository, keeping any manager members it already has. */
export function withGenuineDesignations<T extends object>(repo: T): T {
  const existing = (repo as { manager?: Record<string, unknown> }).manager ?? {};
  Object.assign(repo, { manager: { ...existing, query: genuineDesignationQuery } });
  return repo;
}
