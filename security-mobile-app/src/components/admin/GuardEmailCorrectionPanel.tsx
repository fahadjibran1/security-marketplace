import * as React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radii, spacing, typography } from '../../theme';
import { StatusBadge } from '../StatusBadge';
import { Button } from '../ui/Button';
import { FieldInput, FormField } from '../ui/FormField';
import {
  ApiError,
  formatApiErrorMessage,
  initiateGuardEmailCorrection,
  listGuardEmailCorrections,
  lookupGuardForEmailCorrection,
  type GuardEmailCorrectionLookup,
  type GuardEmailCorrectionRecord,
} from '../../services/api';
import {
  EMAIL_CORRECTION_REASON_MAX,
  EMAIL_CORRECTION_VERIFICATION_METHODS,
  correctionReasonError,
  emailCorrectionError,
  lookupQueryError,
  replacementEmailError,
  type EmailCorrectionVerificationMethod,
} from '../../navigation/guard-email-correction';

const when = (value?: string | null) =>
  value ? new Date(value).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Not recorded';
const errorCode = (error: unknown) => (error instanceof ApiError ? ((error.body as { code?: string } | null)?.code ?? null) : null);

function Choice({ label, checked, onPress }: { label: string; checked: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked }} accessibilityLabel={label} style={styles.choice}>
      <View style={[styles.radio, checked ? styles.boxChecked : null]}>{checked ? <Text style={styles.tick}>●</Text> : null}</View>
      <Text style={styles.choiceLabel}>{label}</Text>
    </Pressable>
  );
}

/**
 * Platform Admin → Guard email correction. Looks up a Guard by email or SIA licence number, shows whether
 * the address is verified, and starts a correction that emails a confirmation link only to the replacement
 * address. The account email does not change until that link is used.
 */
export function GuardEmailCorrectionPanel() {
  const [query, setQuery] = React.useState('');
  const [queryError, setQueryError] = React.useState<string | null>(null);
  const [matches, setMatches] = React.useState<GuardEmailCorrectionLookup[]>([]);
  const [selected, setSelected] = React.useState<GuardEmailCorrectionLookup | null>(null);
  const [rows, setRows] = React.useState<GuardEmailCorrectionRecord[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [searching, setSearching] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [replacementEmail, setReplacementEmail] = React.useState('');
  const [method, setMethod] = React.useState<EmailCorrectionVerificationMethod | null>(null);
  const [reason, setReason] = React.useState('');
  const [identityConfirmed, setIdentityConfirmed] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [feedback, setFeedback] = React.useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true); setLoadError(null);
    try { setRows(await listGuardEmailCorrections()); }
    catch (error) { setLoadError(formatApiErrorMessage(error, 'Unable to load email corrections. Retry or check service health.')); }
    finally { setLoading(false); }
  }, []);
  React.useEffect(() => { void load(); }, [load]);

  const search = async () => {
    const problem = lookupQueryError(query);
    setQueryError(problem);
    if (problem) return;
    setSearching(true); setFeedback(null); setSelected(null);
    try {
      const found = await lookupGuardForEmailCorrection(query);
      setMatches(found);
      if (found.length === 1) setSelected(found[0]);
      if (!found.length) setFeedback({ tone: 'error', message: 'No Guard account matches that email address or SIA licence number.' });
    } catch (error) {
      setFeedback({ tone: 'error', message: emailCorrectionError(errorCode(error), formatApiErrorMessage(error, 'The Guard could not be looked up. Try again.')) });
    } finally { setSearching(false); }
  };

  const initiate = async () => {
    if (!selected) return;
    const emailProblem = replacementEmailError(selected.email, replacementEmail);
    const reasonProblem = correctionReasonError(reason);
    if (emailProblem || reasonProblem || !method || !identityConfirmed) {
      setFormError(emailProblem || reasonProblem || (!method ? 'Choose how identity was verified.' : 'Confirm that the Guard\'s identity was verified.'));
      return;
    }
    setSaving(true); setFormError(null); setFeedback(null);
    try {
      const created = await initiateGuardEmailCorrection({
        userId: selected.userId,
        guardId: selected.guardId,
        replacementEmail: replacementEmail.trim(),
        verificationMethod: method,
        identityConfirmed: true,
        reason: reason.trim(),
      });
      setFeedback({ tone: 'success', message: `A confirmation link was sent to the replacement address. The account email stays ${selected.email} until that link is used.` });
      setReplacementEmail(''); setMethod(null); setReason(''); setIdentityConfirmed(false);
      setSelected({ ...selected, pendingCorrection: created });
      void load();
    } catch (error) {
      setFeedback({ tone: 'error', message: emailCorrectionError(errorCode(error), formatApiErrorMessage(error, 'The email correction was not started. Try again.')) });
    } finally { setSaving(false); }
  };

  return (
    <View style={styles.root} testID="guard-email-correction-panel">
      <View style={styles.headerRow}>
        <Text style={styles.intro}>Look up a Guard by the email currently on the account or by SIA licence number. If the address was mistyped at registration, start a correction after verifying identity. S4 emails a confirmation link only to the replacement address. The account, Guard profile and SIA licence stay on the same records; the email changes only when that link is used.</Text>
        <Button label={loading ? 'Loading…' : 'Refresh'} variant="secondary" size="sm" onPress={() => void load()} disabled={loading} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionLabel}>LOOK UP A GUARD</Text>
        <FormField label="Email address or SIA licence number" required error={queryError ?? undefined}>
          <FieldInput accessibilityLabel="Email address or SIA licence number" value={query} autoCapitalize="none"
            onChangeText={(value: string) => { setQuery(value); if (queryError) setQueryError(null); }} hasError={!!queryError} placeholder="guard@example.com or 16-digit SIA number" />
        </FormField>
        <View style={styles.actions}>
          <Button label={searching ? 'Looking up…' : 'Look up Guard'} variant="primary" size="md" onPress={() => void search()} disabled={searching} />
        </View>
      </View>

      {matches.map((row) => (
        <Pressable key={row.guardId} onPress={() => setSelected(row)} style={[styles.card, selected?.guardId === row.guardId ? styles.cardSelected : null]} accessibilityRole="button" accessibilityLabel={`Guard ${row.fullName}`}>
          <View style={styles.rowHead}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{row.fullName}</Text>
              <Text style={styles.muted}>{row.email} · SIA {row.siaLicenseNumber} · Guard #{row.guardId}</Text>
              <Text style={styles.muted}>{row.isEmailVerified ? 'Email verified' : 'Email not verified'} · account {row.status}</Text>
            </View>
            <StatusBadge label={row.isEmailVerified ? 'Verified' : 'Unverified'} tone={row.isEmailVerified ? 'success' : 'warning'} />
          </View>
          {row.pendingCorrection ? <Text style={styles.warningText}>A correction to {row.pendingCorrection.replacementEmail} is waiting for the replacement mailbox to confirm. Expires {when(row.pendingCorrection.expiresAt)}.</Text> : null}
        </Pressable>
      ))}

      {selected ? (
        <View style={styles.card} testID="guard-email-correction-form">
          <Text style={styles.sectionLabel}>START AN EMAIL CORRECTION</Text>
          <Text style={styles.fieldValue}>{selected.fullName} · {selected.email}</Text>
          <Text style={styles.muted}>{selected.isEmailVerified ? 'This address is verified.' : 'This address is not verified, so the Guard cannot sign in, reset the password, or receive a useful verification email.'}</Text>
          <FormField label="Replacement email address" required>
            <FieldInput accessibilityLabel="Replacement email address" value={replacementEmail} autoCapitalize="none" keyboardType="email-address"
              onChangeText={setReplacementEmail} placeholder="correct.address@example.com" />
          </FormField>
          <FormField label="How was identity verified?" required>
            <View accessibilityRole="radiogroup" style={styles.choices}>
              {EMAIL_CORRECTION_VERIFICATION_METHODS.map((option) => (
                <View key={option.value}>
                  <Choice label={option.label} checked={method === option.value} onPress={() => setMethod(option.value)} />
                </View>
              ))}
            </View>
          </FormField>
          <FormField label="Reason" required helperText={`Why this correction is needed, up to ${EMAIL_CORRECTION_REASON_MAX} characters.`}>
            <FieldInput accessibilityLabel="Reason" value={reason} maxLength={EMAIL_CORRECTION_REASON_MAX} onChangeText={setReason} placeholder="Mistyped email at registration; SIA licence matches" />
          </FormField>
          <Pressable onPress={() => setIdentityConfirmed((value) => !value)} accessibilityRole="checkbox" accessibilityState={{ checked: identityConfirmed }} accessibilityLabel="I verified the Guard's identity" style={styles.choice}>
            <View style={[styles.box, identityConfirmed ? styles.boxChecked : null]}>{identityConfirmed ? <Text style={styles.tick}>✓</Text> : null}</View>
            <Text style={styles.choiceLabel}>I verified the Guard's identity</Text>
          </Pressable>
          {formError ? <Text style={styles.errorText}>{formError}</Text> : null}
          <View style={styles.actions}>
            <Button label={saving ? 'Sending…' : 'Send confirmation to replacement email'} variant="primary" size="md" onPress={() => void initiate()} disabled={saving} />
          </View>
        </View>
      ) : null}

      {feedback ? (
        <View accessibilityLiveRegion="polite" style={feedback.tone === 'success' ? styles.successBox : styles.errorBox}>
          <Text style={feedback.tone === 'success' ? styles.successText : styles.errorText}>{feedback.message}</Text>
        </View>
      ) : null}
      {loadError ? <View style={styles.errorBox}><Text style={styles.errorText}>{loadError}</Text></View> : null}

      <Text style={styles.sectionLabel}>RECENT CORRECTIONS</Text>
      {loading && !rows.length ? <Text style={styles.muted}>Loading corrections…</Text> : null}
      {!loading && !loadError && !rows.length ? (
        <View style={styles.empty}><Text style={styles.emptyTitle}>No Guard email corrections have been started yet.</Text></View>
      ) : null}
      {rows.map((row) => (
        <View key={row.id} style={styles.card} accessibilityLabel={`Email correction ${row.id}`}>
          <View style={styles.rowHead}>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>{row.fullName || `Guard #${row.guardId}`}</Text>
              <Text style={styles.muted}>{row.currentEmail} → {row.replacementEmail}</Text>
              <Text style={styles.muted}>SIA {row.siaLicenseNumber} · started {when(row.createdAt)}</Text>
            </View>
            <StatusBadge label={row.status === 'completed' ? 'Completed' : row.status === 'pending' ? 'Waiting' : 'Superseded'} tone={row.status === 'completed' ? 'success' : row.status === 'pending' ? 'warning' : 'info'} />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.lg },
  headerRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.lg, flexWrap: 'wrap' },
  intro: { ...typography.body, color: colors.textSecondary, flex: 1, minWidth: 260 },
  card: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  cardSelected: { borderColor: colors.accentTealStrong },
  sectionLabel: { ...typography.label, color: colors.textSecondary, letterSpacing: 0.5 },
  rowHead: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.md },
  rowCopy: { flex: 1, gap: 2, minWidth: 0 },
  rowTitle: { ...typography.bodyStrong, color: colors.textPrimary },
  muted: { ...typography.caption, color: colors.textSecondary },
  fieldValue: { ...typography.body, color: colors.textPrimary },
  warningText: { ...typography.caption, color: colors.warning },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  choices: { gap: spacing.xs },
  choice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44 },
  box: { width: 22, height: 22, borderRadius: 4, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  boxChecked: { borderColor: colors.textPrimary },
  tick: { ...typography.caption, color: colors.textPrimary },
  choiceLabel: { ...typography.body, color: colors.textPrimary, flex: 1 },
  empty: { backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: spacing.xl, alignItems: 'center', gap: spacing.xs },
  emptyTitle: { ...typography.bodyStrong, color: colors.textPrimary, textAlign: 'center' },
  successBox: { backgroundColor: colors.successSurface, borderColor: colors.successBorder, borderWidth: 1, borderRadius: radii.md, padding: spacing.md },
  successText: { ...typography.body, color: colors.success },
  errorBox: { backgroundColor: colors.dangerSurface, borderColor: colors.dangerBorder, borderWidth: 1, borderRadius: radii.md, padding: spacing.md, gap: spacing.sm },
  errorText: { ...typography.body, color: colors.danger },
});
