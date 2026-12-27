-- REVIEW ONLY; separately from RLS. No service_role or owner grant changes.
BEGIN;
SET LOCAL lock_timeout = '250ms';
SET LOCAL statement_timeout = '5s';
DO $candidate$
DECLARE
  expected text[] := ARRAY[
    'assignments_id_seq',
    'attachments_id_seq',
    'attendance_events_id_seq',
    'audit_logs_id_seq',
    'auth_sessions_id_seq',
    'client_portal_users_id_seq',
    'client_shift_disputes_id_seq',
    'client_weekly_approval_lines_id_seq',
    'client_weekly_approval_requests_id_seq',
    'clients_id_seq',
    'companies_id_seq',
    'company_guard_employment_records_id_seq',
    'company_guard_invitations_id_seq',
    'company_guard_payroll_records_id_seq',
    'company_guards_id_seq',
    'company_invitations_id_seq',
    'company_memberships_id_seq',
    'company_shift_policies_id_seq',
    'company_verification_records_id_seq',
    'compliance_records_id_seq',
    'contract_pricing_rules_id_seq',
    'daily_logs_id_seq',
    'guard_availability_overrides_id_seq',
    'guard_availability_rules_id_seq',
    'guard_bank_details_id_seq',
    'guard_compliance_checks_id_seq',
    'guard_documents_id_seq',
    'guard_driving_profiles_id_seq',
    'guard_email_corrections_id_seq',
    'guard_emergency_contacts_id_seq',
    'guard_leave_id_seq',
    'guard_notification_dispatches_id_seq',
    'guard_profiles_id_seq',
    'guard_screenings_id_seq',
    'incidents_id_seq',
    'invoice_batches_id_seq',
    'job_applications_id_seq',
    'job_matches_id_seq',
    'job_slots_id_seq',
    'jobs_id_seq',
    'notifications_id_seq',
    'patrol_checkpoint_visits_id_seq',
    'patrol_checkpoints_id_seq',
    'patrol_evidence_exports_id_seq',
    'patrol_evidence_holds_id_seq',
    'patrol_evidence_id_seq',
    'patrol_exceptions_id_seq',
    'patrol_policies_id_seq',
    'patrol_reconciliation_runs_id_seq',
    'patrol_route_checkpoints_id_seq',
    'patrol_routes_id_seq',
    'patrol_runs_id_seq',
    'patrol_schedules_id_seq',
    'patrol_storage_usage_daily_id_seq',
    'patrol_storage_usage_id_seq',
    'patrol_sync_recovery_grants_id_seq',
    'pay_rule_configs_id_seq',
    'payment_records_id_seq',
    'payroll_batches_id_seq',
    'push_devices_id_seq',
    'rota_slots_id_seq',
    'safety_alerts_id_seq',
    'screening_addresses_id_seq',
    'screening_consents_id_seq',
    'screening_evidence_id_seq',
    'screening_exceptions_id_seq',
    'screening_history_id_seq',
    'screening_references_id_seq',
    'shift_amendments_id_seq',
    'shifts_id_seq',
    'sites_id_seq',
    'timesheets_id_seq',
    'typeorm_migrations_id_seq',
    'user_verification_tokens_id_seq',
    'users_id_seq',
    'welfare_reminders_id_seq'
  ];
  actual text[];
  obj text;
BEGIN
  IF current_user <> 'postgres' THEN RAISE EXCEPTION 'Expected verified postgres owner'; END IF;
  SELECT array_agg(c.relname::text ORDER BY c.relname::text) INTO actual
    FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='S';
  IF actual IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Sequence inventory changed'; END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='S' AND c.relowner<>(SELECT oid FROM pg_roles WHERE rolname='postgres')) THEN
    RAISE EXCEPTION 'Unexpected sequence owner';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='S' AND
      NOT (has_sequence_privilege('anon',c.oid,'SELECT') AND has_sequence_privilege('anon',c.oid,'USAGE') AND has_sequence_privilege('anon',c.oid,'UPDATE')
       AND has_sequence_privilege('authenticated',c.oid,'SELECT') AND has_sequence_privilege('authenticated',c.oid,'USAGE') AND has_sequence_privilege('authenticated',c.oid,'UPDATE'))) THEN
    RAISE EXCEPTION 'Sequence ACL changed: review before applying';
  END IF;
  FOREACH obj IN ARRAY expected LOOP
    EXECUTE format('REVOKE SELECT, USAGE, UPDATE ON SEQUENCE public.%I FROM anon, authenticated', obj);
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
    WHERE n.nspname='public' AND c.relkind='S' AND
      (has_sequence_privilege('anon',c.oid,'SELECT,USAGE,UPDATE') OR has_sequence_privilege('authenticated',c.oid,'SELECT,USAGE,UPDATE'))) THEN
    RAISE EXCEPTION 'Client sequence privileges remain through another grant';
  END IF;
END
$candidate$;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE SELECT, USAGE, UPDATE ON SEQUENCES FROM anon, authenticated;
COMMIT;
