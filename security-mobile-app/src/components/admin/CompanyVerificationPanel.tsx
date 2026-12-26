import * as React from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme';
import { StatusBadge } from '../StatusBadge';
import { Button } from '../ui/Button';
import { ConfirmationDialog } from '../ui/ConfirmationDialog';
import { FilterBar } from '../ui/FilterBar';
import { FieldInput, FieldTextarea, FormField } from '../ui/FormField';
import {
  ApiError, decideCompanyVerification, formatApiErrorMessage, getCompanyVerificationHistory, listCompanyVerification,
  saveCompanyVerificationEvidence,
} from '../../services/api';
import {
  VERIFICATION_LIST_FILTERS, VERIFICATION_REASON_MAX,
  countByVerificationStatus, filterVerificationCompanies, mandatoryEvidenceGaps, verificationActionsFor, verificationConfirmation,
  verificationDecisionError, verificationDisplayLabel, verificationDisplayTone, verificationHistoryTitle, verificationReasonError,
  type AdminVerificationCompany, type CompanyVerificationRecord, type VerificationAction, type VerificationHistoryEntry, type VerificationListFilter,
} from '../../navigation/company-verification';

const when = (value?: string | null) => (value ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not recorded');
const dateOnly = (value?: string | null) => (value ? String(value).slice(0, 10) : '');
const textOr = (value: unknown, fallback = 'Not provided') => (value === null || value === undefined || String(value).trim() === '' ? fallback : String(value));

const emptyRecord = (company: AdminVerificationCompany): CompanyVerificationRecord => ({
  companiesHouseStatus: company.verificationRecord?.companiesHouseStatus ?? 'unchecked',
  companiesHouseNumberChecked: company.verificationRecord?.companiesHouseNumberChecked ?? company.companyNumber ?? '',
  companiesHouseCheckedAt: dateOnly(company.verificationRecord?.companiesHouseCheckedAt) || '',
  companiesHouseReference: company.verificationRecord?.companiesHouseReference ?? '',
  representativeName: company.verificationRecord?.representativeName ?? '',
  representativeRole: company.verificationRecord?.representativeRole ?? '',
  representativeVerificationStatus: company.verificationRecord?.representativeVerificationStatus ?? 'unchecked',
  licences: company.verificationRecord?.licences ?? [],
  supportingDocumentReferences: company.verificationRecord?.supportingDocumentReferences ?? '',
  supportingNotes: company.verificationRecord?.supportingNotes ?? '',
  reviewDueAt: dateOnly(company.verificationRecord?.reviewDueAt) || '',
  evidenceVerified: company.verificationRecord?.evidenceVerified === true,
  reviewerDecisionNote: company.verificationRecord?.reviewerDecisionNote ?? '',
});

/**
 * S4-CV-01 / S4-003 Platform Admin: Company Verification. Lists companies by verification state, shows each company's
 * registration details, structured evidence checklist, renewal date, supporting references and verification history,
 * and records Approve / Reject / Suspend / Reinstate decisions through PUT /admin/companies/:id/verification.
 * Approval is refused unless the mandatory evidence-backed checks are recorded.
 */
export function CompanyVerificationPanel() {
  const wide = useWindowDimensions().width >= 1100;
  const [rows, setRows] = React.useState<AdminVerificationCompany[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [filter, setFilter] = React.useState<VerificationListFilter>('pending_verification');
  const [query, setQuery] = React.useState('');
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [history, setHistory] = React.useState<VerificationHistoryEntry[] | null>(null);
  const [historyError, setHistoryError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState<VerificationAction | null>(null);
  const [reason, setReason] = React.useState('');
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  const [confirming, setConfirming] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [savingEvidence, setSavingEvidence] = React.useState(false);
  const [feedback, setFeedback] = React.useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [draft, setDraft] = React.useState<CompanyVerificationRecord | null>(null);
  const [licenceKind, setLicenceKind] = React.useState('sia_acs');
  const [licenceReference, setLicenceReference] = React.useState('');
  const [licenceExpiry, setLicenceExpiry] = React.useState('');

  const load = React.useCallback(async () => {
    setLoading(true); setLoadError(null);
    try { setRows(await listCompanyVerification()); }
    catch (error) { setLoadError(formatApiErrorMessage(error, 'Unable to load company verification. Retry or check service health.')); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const loadHistory = React.useCallback(async (companyId: number) => {
    setHistory(null); setHistoryError(null);
    try { setHistory(await getCompanyVerificationHistory(companyId)); }
    catch (error) { setHistoryError(formatApiErrorMessage(error, 'The verification history could not be loaded.')); }
  }, []);

  const counts = React.useMemo(() => countByVerificationStatus(rows), [rows]);
  const visible = React.useMemo(() => filterVerificationCompanies(rows, filter, query), [rows, filter, query]);
  const selected = rows.find((row) => row.id === selectedId) ?? null;
  const actions = verificationActionsFor(selected?.verificationStatus);
  const gaps = selected ? mandatoryEvidenceGaps(selected.verificationRecord ?? draft) : [];

  const resetDecision = () => { setPending(null); setReason(''); setReasonError(null); setConfirming(false); };
  const open = (row: AdminVerificationCompany) => {
    setSelectedId(row.id); setFeedback(null); resetDecision(); setDraft(emptyRecord(row));
    setLicenceKind('sia_acs'); setLicenceReference(''); setLicenceExpiry('');
    void loadHistory(row.id);
  };
  const close = () => { setSelectedId(null); setHistory(null); setFeedback(null); setDraft(null); resetDecision(); };

  const begin = (action: VerificationAction) => {
    setFeedback(null); setReasonError(null); setReason('');
    if ((action.key === 'approve' || action.key === 'reinstate') && gaps.length) {
      setFeedback({ tone: 'error', message: `Record the mandatory checks before approving: ${gaps.join(', ')}.` });
      return;
    }
    setPending(action);
    if (!action.reasonRequired) setConfirming(true);
  };
  const continueWithReason = () => {
    if (!pending) return;
    const problem = verificationReasonError(pending, reason);
    setReasonError(problem);
    if (!problem) setConfirming(true);
  };
  const submit = async () => {
    if (!selected || !pending) return;
    setSaving(true);
    const decided = pending;
    try {
      const updated = await decideCompanyVerification(selected.id, decided.target, decided.reasonRequired ? reason : undefined);
      setRows((current) => current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      setDraft(emptyRecord(updated));
      setFeedback({ tone: 'success', message: `${updated.name} is now ${verificationDisplayLabel(updated).toLocaleLowerCase()}. The decision is recorded in the audit history.` });
      resetDecision();
      void loadHistory(updated.id);
    } catch (error) {
      const body = error instanceof ApiError ? (error.body as { code?: string } | null) : null;
      const status = error instanceof ApiError ? error.status : undefined;
      setFeedback({ tone: 'error', message: verificationDecisionError(status, body?.code ?? undefined, formatApiErrorMessage(error, 'The decision was not saved. Try again.')) });
      resetDecision();
      if (status === 409) { void load(); void loadHistory(selected.id); }
    } finally { setSaving(false); }
  };

  const saveEvidence = async () => {
    if (!selected || !draft) return;
    setSavingEvidence(true); setFeedback(null);
    try {
      const licences = [...(draft.licences ?? [])];
      if (licenceReference.trim()) {
        licences.push({ kind: licenceKind, reference: licenceReference.trim(), expiresAt: licenceExpiry.trim() || null, notes: null });
      }
      const payload: CompanyVerificationRecord = {
        ...draft,
        companiesHouseCheckedAt: draft.companiesHouseCheckedAt ? new Date(`${dateOnly(draft.companiesHouseCheckedAt)}T00:00:00.000Z`).toISOString() : null,
        reviewDueAt: draft.reviewDueAt ? new Date(`${dateOnly(draft.reviewDueAt)}T00:00:00.000Z`).toISOString() : null,
        licences,
      };
      const updated = await saveCompanyVerificationEvidence(selected.id, payload);
      setRows((current) => current.map((row) => (row.id === updated.id ? { ...row, ...updated } : row)));
      setDraft(emptyRecord(updated));
      setLicenceReference(''); setLicenceExpiry('');
      setFeedback({ tone: 'success', message: 'Verification evidence saved. Approval still needs a separate decision.' });
      void loadHistory(updated.id);
    } catch (error) {
      setFeedback({ tone: 'error', message: formatApiErrorMessage(error, 'The verification evidence was not saved. Try again.') });
    } finally { setSavingEvidence(false); }
  };

  const confirmation = pending && selected ? verificationConfirmation(pending, selected.name) : null;
  const patchDraft = (patch: Partial<CompanyVerificationRecord>) => setDraft((current) => (current ? { ...current, ...patch } : current));

  const list = (
    <View style={styles.listColumn}>
      <View style={styles.counts}>
        {(['pending_verification', 'approved', 'rejected', 'suspended'] as const).map((status) => (
          <Pressable key={status} accessibilityRole="button" accessibilityLabel={`${status}: ${counts[status]} companies`}
            onPress={() => { setFilter(status); close(); }} style={[styles.countCard, filter === status && styles.countCardActive]}>
            <Text style={styles.countLabel}>{status === 'pending_verification' ? 'Pending' : status[0].toUpperCase() + status.slice(1)}</Text>
            <Text style={styles.countValue}>{loading && !rows.length ? '—' : counts[status]}</Text>
          </Pressable>
        ))}
      </View>
      <FilterBar
        searchValue={query}
        onSearchChange={setQuery}
        searchPlaceholder="Search name, company number, owner email or address"
        filters={VERIFICATION_LIST_FILTERS.map((option) => ({ id: option.key, label: option.label, active: filter === option.key, onToggle: () => { setFilter(option.key); close(); } }))}
      />
      {loadError ? <View style={styles.errorBox}><Text style={styles.errorText}>{loadError}</Text><Button label="Retry" variant="secondary" size="sm" onPress={() => void load()} /></View> : null}
      {loading && !rows.length ? <Text style={styles.muted}>Loading companies…</Text> : null}
      {!loading && !loadError && !visible.length ? (
        <View style={styles.empty}>
          <Text style={styles.emptyTitle}>{query ? 'No matching companies' : filter === 'pending_verification' ? 'No companies are waiting for verification' : `No ${filter === 'all' ? '' : filter.replace('_', ' ') + ' '}companies`}</Text>
          <Text style={styles.muted}>{query ? 'Clear or change the search.' : 'Newly registered companies appear under Pending.'}</Text>
        </View>
      ) : null}
      {visible.map((row) => (
        <Pressable key={row.id} accessibilityRole="button" accessibilityLabel={`Open ${row.name} verification`} accessibilityState={{ selected: row.id === selectedId }}
          onPress={() => open(row)} style={[styles.row, row.id === selectedId && styles.rowActive]}>
          <View style={styles.rowCopy}>
            <Text style={styles.rowTitle}>{row.name}</Text>
            <Text style={styles.muted}>Company no. {textOr(row.companyNumber)} · {textOr(row.owner?.email, 'No owner email')}</Text>
            <Text style={styles.muted}>{row.verificationStatus === 'pending_verification' ? `Registered ${when(row.registeredAt)}` : `Decided ${when(row.verificationDecidedAt)}`}</Text>
            {row.legacyEvidenceReviewRequired ? <Text style={styles.legacyFlag}>Legacy approval — evidence review needed</Text> : null}
          </View>
          <StatusBadge label={verificationDisplayLabel(row)} tone={verificationDisplayTone(row)} />
        </Pressable>
      ))}
    </View>
  );

  const detail = selected && draft ? (
    <View style={styles.detail} accessibilityLabel={`${selected.name} verification detail`}>
      <View style={styles.detailHead}>
        <View style={styles.rowCopy}>
          <Text style={styles.detailTitle}>{selected.name}</Text>
          <Text style={styles.muted}>Company #{selected.id}</Text>
        </View>
        <StatusBadge label={verificationDisplayLabel(selected)} tone={verificationDisplayTone(selected)} />
      </View>

      {selected.legacyEvidenceReviewRequired ? (
        <View style={styles.noteBox}>
          <Text style={styles.fieldLabel}>Legacy approval — evidence review needed</Text>
          <Text style={styles.fieldValue}>This company kept its existing approval. Record the evidence-backed checks before treating it as verified.</Text>
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>REGISTRATION DETAILS</Text>
      {([
        ['Company name', selected.name],
        ['Company number', selected.companyNumber],
        ['Registered address', selected.address],
        ['Contact details', selected.contactDetails],
        ['Owner email', selected.owner?.email],
        ['Owner phone', selected.owner?.phone],
        ['Registered', when(selected.registeredAt)],
      ] as Array<[string, unknown]>).map(([label, value]) => (
        <View key={label} style={styles.field}><Text style={styles.fieldLabel}>{label}</Text><Text style={styles.fieldValue}>{textOr(value)}</Text></View>
      ))}

      {selected.verificationNote ? (
        <View style={styles.noteBox}>
          <Text style={styles.fieldLabel}>{selected.verificationStatus === 'suspended' ? 'Suspension reason (shown to the company)' : selected.verificationStatus === 'rejected' ? 'Rejection reason (shown to the company)' : 'Note shown to the company'}</Text>
          <Text style={styles.fieldValue}>{selected.verificationNote}</Text>
          <Text style={styles.muted}>Decided {when(selected.verificationDecidedAt)}</Text>
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>VERIFICATION CHECKLIST</Text>
      <Text style={styles.muted}>Approval requires a Companies House check, an authorised representative check, and your reviewer confirmation. Licences and accreditations are recorded when supplied; they are not S4 approval.</Text>
      {gaps.length ? <Text style={styles.legacyFlag}>Outstanding: {gaps.join(', ')}</Text> : <Text style={styles.muted}>Mandatory checks are recorded.</Text>}

      <FormField label="Companies House status" helperText="verified, mismatch, unchecked or not_applicable">
        <FieldInput accessibilityLabel="Companies House status" value={draft.companiesHouseStatus ?? ''} onChangeText={(value: string) => patchDraft({ companiesHouseStatus: value })} />
      </FormField>
      <FormField label="Company number checked">
        <FieldInput accessibilityLabel="Company number checked" value={draft.companiesHouseNumberChecked ?? ''} onChangeText={(value: string) => patchDraft({ companiesHouseNumberChecked: value })} />
      </FormField>
      <FormField label="Companies House check date" helperText="YYYY-MM-DD">
        <FieldInput accessibilityLabel="Companies House check date" value={dateOnly(draft.companiesHouseCheckedAt)} onChangeText={(value: string) => patchDraft({ companiesHouseCheckedAt: value })} />
      </FormField>
      <FormField label="Companies House reference">
        <FieldInput accessibilityLabel="Companies House reference" value={draft.companiesHouseReference ?? ''} onChangeText={(value: string) => patchDraft({ companiesHouseReference: value })} />
      </FormField>
      <FormField label="Authorised representative name">
        <FieldInput accessibilityLabel="Authorised representative name" value={draft.representativeName ?? ''} onChangeText={(value: string) => patchDraft({ representativeName: value })} />
      </FormField>
      <FormField label="Authorised representative role">
        <FieldInput accessibilityLabel="Authorised representative role" value={draft.representativeRole ?? ''} onChangeText={(value: string) => patchDraft({ representativeRole: value })} />
      </FormField>
      <FormField label="Representative verification status" helperText="verified, failed or unchecked">
        <FieldInput accessibilityLabel="Representative verification status" value={draft.representativeVerificationStatus ?? ''} onChangeText={(value: string) => patchDraft({ representativeVerificationStatus: value })} />
      </FormField>
      <FormField label="Review due date" helperText="YYYY-MM-DD">
        <FieldInput accessibilityLabel="Review due date" value={dateOnly(draft.reviewDueAt)} onChangeText={(value: string) => patchDraft({ reviewDueAt: value })} />
      </FormField>
      <FormField label="Supporting document references">
        <FieldTextarea accessibilityLabel="Supporting document references" value={draft.supportingDocumentReferences ?? ''} onChangeText={(value: string) => patchDraft({ supportingDocumentReferences: value })} minLines={2} />
      </FormField>
      <FormField label="Supporting notes">
        <FieldTextarea accessibilityLabel="Supporting notes" value={draft.supportingNotes ?? ''} onChangeText={(value: string) => patchDraft({ supportingNotes: value })} minLines={2} />
      </FormField>
      <FormField label="Reviewer decision note">
        <FieldTextarea accessibilityLabel="Reviewer decision note" value={draft.reviewerDecisionNote ?? ''} onChangeText={(value: string) => patchDraft({ reviewerDecisionNote: value })} minLines={2} />
      </FormField>

      <Text style={styles.sectionLabel}>LICENCES AND ACCREDITATIONS</Text>
      {(draft.licences ?? []).length ? (draft.licences ?? []).map((item, index) => (
        <Text key={`${item.kind}-${item.reference}-${index}`} style={styles.fieldValue}>{item.kind}: {item.reference}{item.expiresAt ? ` · expires ${dateOnly(item.expiresAt)}` : ''}</Text>
      )) : <Text style={styles.muted}>No licences or accreditations recorded.</Text>}
      <FormField label="Licence or accreditation kind" helperText="sia_acs, insurance, iso or other">
        <FieldInput accessibilityLabel="Licence or accreditation kind" value={licenceKind} onChangeText={setLicenceKind} />
      </FormField>
      <FormField label="Licence or accreditation reference">
        <FieldInput accessibilityLabel="Licence or accreditation reference" value={licenceReference} onChangeText={setLicenceReference} />
      </FormField>
      <FormField label="Licence expiry" helperText="YYYY-MM-DD">
        <FieldInput accessibilityLabel="Licence expiry" value={licenceExpiry} onChangeText={setLicenceExpiry} />
      </FormField>

      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: draft.evidenceVerified === true }}
        onPress={() => patchDraft({ evidenceVerified: !draft.evidenceVerified })} style={styles.checkRow}>
        <Text style={styles.fieldValue}>{draft.evidenceVerified ? '☑' : '☐'} Reviewer confirmation: mandatory checks completed</Text>
      </Pressable>
      <Button label={savingEvidence ? 'Saving evidence…' : 'Save verification evidence'} variant="secondary" size="md" onPress={() => void saveEvidence()} disabled={savingEvidence} />

      {feedback ? (
        <View accessibilityLiveRegion="polite" style={feedback.tone === 'success' ? styles.successBox : styles.errorBox}>
          <Text style={feedback.tone === 'success' ? styles.successText : styles.errorText}>{feedback.message}</Text>
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>DECISION</Text>
      {actions.length ? (
        <View style={styles.actions}>
          {actions.map((action) => (
            <View key={action.key}>
              <Button label={action.label} variant={action.danger ? 'danger' : 'primary'} size="md"
                disabled={saving || (pending?.key === action.key && action.reasonRequired)} onPress={() => begin(action)} />
            </View>
          ))}
        </View>
      ) : <Text style={styles.muted}>{selected.verificationStatus === 'rejected' ? 'A rejected company cannot be approved directly. It must correct its details, ask S4 to reconsider, and have its evidence reviewed again.' : 'No decision is available for this state.'}</Text>}
      {selected.verificationStatus === 'rejected' ? <Text style={styles.muted}>A rejected company can correct its details and ask S4 to reconsider; it then returns to Pending.</Text> : null}

      {pending?.reasonRequired ? (
        <View style={styles.reasonBox}>
          <FormField label={pending.key === 'reject' ? 'Reason for rejection' : 'Reason for suspension'} required
            helperText="The company is shown this reason. Be specific about what is wrong and what it can do."
            error={reasonError ?? undefined}>
            <FieldTextarea accessibilityLabel={pending.key === 'reject' ? 'Reason for rejection' : 'Reason for suspension'}
              value={reason} onChangeText={(value: string) => { setReason(value); if (reasonError) setReasonError(null); }}
              maxLength={VERIFICATION_REASON_MAX} hasError={!!reasonError} minLines={3}
              placeholder={pending.key === 'reject' ? 'e.g. The company number does not match the registered name.' : 'e.g. Insurance certificate has expired.'} />
          </FormField>
          <Text style={styles.muted}>{reason.trim().length}/{VERIFICATION_REASON_MAX}</Text>
          <View style={styles.actions}>
            <Button label="Cancel" variant="secondary" size="md" onPress={resetDecision} disabled={saving} />
            <Button label={`Continue to ${pending.label.toLocaleLowerCase()}`} variant="danger" size="md" onPress={continueWithReason} disabled={saving} />
          </View>
        </View>
      ) : null}

      <Text style={styles.sectionLabel}>VERIFICATION HISTORY</Text>
      {historyError ? <Text style={styles.errorText}>{historyError}</Text> : null}
      {!history && !historyError ? <Text style={styles.muted}>Loading history…</Text> : null}
      {history && !history.length ? <Text style={styles.muted}>{selected.verificationStatus === 'approved' && !selected.verificationDecidedAt ? 'No decisions recorded. This company existed before verification was introduced and was approved automatically.' : 'No verification decisions yet.'}</Text> : null}
      {history?.map((entry) => (
        <View key={entry.id} style={styles.historyRow}>
          <Text style={styles.rowTitle}>{verificationHistoryTitle(entry)}</Text>
          <Text style={styles.muted}>{when(entry.at)} · {entry.actor ? `${entry.actor.email} (${entry.actor.role === 'admin' ? 'S4 Platform Admin' : 'company'})` : 'System'}</Text>
          {entry.note ? <Text style={styles.fieldValue}>“{entry.note}”</Text> : null}
        </View>
      ))}

      <Pressable accessibilityRole="button" onPress={close}><Text style={styles.link}>Close</Text></Pressable>
    </View>
  ) : null;

  return (
    <View style={styles.root}>
      <View style={styles.headerRow}>
        <Text style={styles.intro}>Approve a company only after the evidence checklist is complete. A company is never described as verified without those checks. Legacy approvals stay in place and are flagged for evidence review. Rejection and suspension reasons are shown to the company. Every decision is recorded in the audit history.</Text>
        <Button label={loading ? 'Loading…' : 'Refresh'} variant="secondary" size="sm" onPress={() => { void load(); if (selectedId) void loadHistory(selectedId); }} disabled={loading} />
      </View>
      <View style={[styles.layout, wide && styles.layoutWide]}>
        <View style={wide ? styles.half : null}>{list}</View>
        {detail ? <View style={wide ? styles.half : null}>{detail}</View> : null}
      </View>
      {confirmation ? (
        <ConfirmationDialog
          visible={confirming}
          onClose={() => { if (!saving) { setConfirming(false); if (!pending?.reasonRequired) setPending(null); } }}
          onConfirm={() => void submit()}
          title={confirmation.title}
          message={pending?.reasonRequired ? `${confirmation.message}\n\nReason: “${reason.trim()}”` : confirmation.message}
          confirmLabel={confirmation.confirmLabel}
          variant={pending?.danger ? 'danger' : 'standard'}
          loading={saving}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.lg, flexWrap: 'wrap' },
  intro: { ...typography.body, color: colors.textSecondary, flex: 1, minWidth: 260 },
  layout: { gap: spacing.lg },
  layoutWide: { flexDirection: 'row', alignItems: 'flex-start' },
  half: { flex: 1, minWidth: 0 },
  listColumn: { gap: spacing.md },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  countCard: { flexGrow: 1, minWidth: 120, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
  countCardActive: { borderColor: colors.primaryNavy, borderWidth: 2 },
  countLabel: { ...typography.label, color: colors.textSecondary },
  countValue: { fontSize: 26, lineHeight: 30, fontWeight: '700', color: colors.textPrimary },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
  rowActive: { borderColor: colors.primaryNavy, borderWidth: 2 },
  rowCopy: { flex: 1, gap: 2, minWidth: 0 },
  rowTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  muted: { ...typography.caption, color: colors.textSecondary },
  empty: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: spacing.xl, alignItems: 'center', gap: spacing.xs },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary, textAlign: 'center' },
  detail: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm },
  detailHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  detailTitle: { ...typography.heading, color: colors.textPrimary },
  sectionLabel: { ...typography.label, color: colors.textSecondary, letterSpacing: 0.5, marginTop: spacing.md },
  field: { gap: 2, paddingVertical: spacing.xs, borderBottomColor: colors.border, borderBottomWidth: 1 },
  fieldLabel: { ...typography.caption, color: colors.textSecondary, fontWeight: '600' },
  fieldValue: { ...typography.body, color: colors.textPrimary },
  noteBox: { backgroundColor: colors.warningSurface, borderColor: colors.warningBorder, borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: 4, marginTop: spacing.sm },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  reasonBox: { backgroundColor: colors.surfaceSubtle, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  historyRow: { borderLeftColor: colors.accentTeal, borderLeftWidth: 3, paddingLeft: spacing.md, paddingVertical: spacing.xs, gap: 2 },
  successBox: { backgroundColor: colors.successSurface, borderColor: colors.successBorder, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
  successText: { ...typography.body, color: colors.success },
  errorBox: { backgroundColor: colors.dangerSurface, borderColor: colors.dangerBorder, borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  errorText: { ...typography.body, color: colors.danger },
  link: { ...typography.label, color: colors.primaryNavy, paddingVertical: spacing.sm },
  legacyFlag: { ...typography.caption, color: colors.warning, fontWeight: '600' },
  checkRow: { paddingVertical: spacing.sm },
});
