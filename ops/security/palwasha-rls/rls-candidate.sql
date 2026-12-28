-- REVIEW ONLY. Not in the TypeORM migration directory. Never run on production without approval.
-- Test in a disposable database. Production rollout should be separately rehearsed in bounded batches.
BEGIN;
SET LOCAL lock_timeout = '250ms';
SET LOCAL statement_timeout = '5s';
DO $candidate$
DECLARE
  expected text[] := ARRAY[
    'assignments',
    'attachments',
    'attendance_events',
    'audit_logs',
    'auth_sessions',
    'client_portal_users',
    'client_shift_disputes',
    'client_weekly_approval_lines',
    'client_weekly_approval_requests',
    'clients',
    'companies',
    'company_guard_employment_records',
    'company_guard_invitations',
    'company_guard_payroll_records',
    'company_guards',
    'company_invitations',
    'company_memberships',
    'company_shift_policies',
    'company_verification_records',
    'compliance_records',
    'contract_pricing_rules',
    'daily_logs',
    'guard_availability_overrides',
    'guard_availability_rules',
    'guard_bank_details',
    'guard_compliance_checks',
    'guard_documents',
    'guard_driving_profiles',
    'guard_email_corrections',
    'guard_emergency_contacts',
    'guard_leave',
    'guard_notification_dispatches',
    'guard_profiles',
    'guard_screenings',
    'incidents',
    'invoice_batches',
    'job_applications',
    'job_matches',
    'job_slots',
    'jobs',
    'notifications',
    'patrol_checkpoint_visits',
    'patrol_checkpoints',
    'patrol_evidence',
    'patrol_evidence_exports',
    'patrol_evidence_holds',
    'patrol_exceptions',
    'patrol_policies',
    'patrol_reconciliation_runs',
    'patrol_route_checkpoints',
    'patrol_routes',
    'patrol_runs',
    'patrol_schedules',
    'patrol_storage_usage',
    'patrol_storage_usage_daily',
    'patrol_sweep_watermarks',
    'patrol_sync_recovery_grants',
    'pay_rule_configs',
    'payment_records',
    'payroll_batches',
    'platform_admin_mfa',
    'push_devices',
    'rota_slots',
    'safety_alerts',
    'screening_addresses',
    'screening_consents',
    'screening_evidence',
    'screening_exceptions',
    'screening_history',
    'screening_references',
    'shift_amendments',
    'shifts',
    'sites',
    'timesheets',
    'typeorm_migrations',
    'user_verification_tokens',
    'users',
    'welfare_reminders'
  ];
  actual text[];
  obj text;
BEGIN
  IF current_user <> 'postgres' OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=current_user AND (rolsuper OR rolbypassrls)) THEN
    RAISE EXCEPTION 'Expected verified postgres owner with RLS bypass';
  END IF;
  SELECT array_agg(c.relname::text ORDER BY c.relname::text) INTO actual
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p');
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Public relation inventory changed'; END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND
      (c.relowner<>(SELECT oid FROM pg_roles WHERE rolname='postgres') OR c.relrowsecurity OR c.relforcerowsecurity)) THEN
    RAISE EXCEPTION 'Unexpected owner or RLS state';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_policies WHERE schemaname='public') THEN
    RAISE EXCEPTION 'Unexpected policy; review access model';
  END IF;
  -- Predefined pg_* group roles are not login roles. Effective privileges of ordinary roles,
  -- including those inherited from groups, are independently evaluated.
  IF EXISTS (SELECT 1 FROM pg_roles r CROSS JOIN pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind IN ('r','p') AND (r.rolcanlogin OR r.rolname NOT LIKE 'pg\_%' ESCAPE '\')
      AND NOT r.rolbypassrls AND NOT r.rolsuper AND
      (has_table_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
        OR has_any_column_privilege(r.oid,c.oid,'SELECT,INSERT,UPDATE,REFERENCES'))) THEN
    RAISE EXCEPTION 'Non-bypass role has table privileges: stop for review';
  END IF;
  FOREACH obj IN ARRAY expected LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',obj);
  END LOOP;
END
$candidate$;
COMMIT;
