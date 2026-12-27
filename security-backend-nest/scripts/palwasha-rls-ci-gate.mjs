if (process.env.GITHUB_ACTIONS !== 'true') {
  console.log('SKIPPED: Palwasha RLS fixture requires the disposable GitHub Actions PostgreSQL service.');
} else {
  await import('./palwasha-rls-rehearsal.spec.mjs');
}
