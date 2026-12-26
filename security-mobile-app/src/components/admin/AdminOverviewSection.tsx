import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../theme';
import { formatApiErrorMessage, getAdminOverview, type AdminOverviewBucket, type AdminOverviewResponse } from '../../services/api';
import type { AdminSection } from '../../navigation/admin-portal';

type Metric = { key: string; label: string; value: number; section?: AdminSection };

function kpiCards(bucket: AdminOverviewBucket): Metric[] {
  return [
    { key: 'guards-total', label: 'Registered guards', value: bucket.guards.total, section: 'guards' },
    { key: 'guards-verified', label: 'Guards email-verified', value: bucket.guards.emailVerified, section: 'guards' },
    { key: 'guards-unverified', label: 'Guards email-unverified', value: bucket.guards.emailUnverified, section: 'guards' },
    { key: 'guards-active', label: 'Active guards', value: bucket.guards.active, section: 'guards' },
    { key: 'guards-pending', label: 'Guards pending approval', value: bucket.guards.pendingApproval, section: 'guards' },
    { key: 'guards-suspended', label: 'Suspended guards', value: bucket.guards.suspended, section: 'guards' },
    { key: 'guards-rejected', label: 'Rejected guards', value: bucket.guards.rejected, section: 'guards' },
    { key: 'guards-incomplete', label: 'Incomplete guard profiles', value: bucket.guards.incompleteProfiles, section: 'guards' },
    { key: 'companies-total', label: 'Registered companies', value: bucket.companies.total, section: 'companies' },
    { key: 'companies-pending', label: 'Companies pending verification', value: bucket.companies.pendingVerification, section: 'verification' },
    { key: 'companies-approved', label: 'Approved companies', value: bucket.companies.approved, section: 'companies' },
    { key: 'companies-rejected', label: 'Rejected companies', value: bucket.companies.rejected, section: 'companies' },
    { key: 'companies-suspended', label: 'Suspended companies', value: bucket.companies.suspended, section: 'companies' },
    { key: 'companies-onboarding', label: 'Companies onboarding', value: bucket.companies.onboarding, section: 'companies' },
  ];
}

function attentionCards(bucket: AdminOverviewBucket): Metric[] {
  return [
    { key: 'queue-verification', label: 'Companies awaiting verification', value: bucket.queues.companyVerificationOutstanding, section: 'verification' },
    { key: 'queue-screening', label: 'Screening files needing review', value: bucket.queues.screeningNeedsReview, section: 'screening' },
    { key: 'queue-screening-attention', label: 'Screening files requiring Guard action', value: bucket.queues.screeningRequiresAttention, section: 'screening' },
    { key: 'queue-sia-soon', label: 'SIA expiries within 30 days', value: bucket.queues.siaExpiringWithin30Days, section: 'guards' },
    { key: 'queue-sia-expired', label: 'SIA licences expired', value: bucket.queues.siaExpired, section: 'guards' },
    { key: 'queue-rtw-soon', label: 'Right to work expiries within 30 days', value: bucket.queues.rtwExpiringWithin30Days, section: 'guards' },
    { key: 'queue-rtw-expired', label: 'Right to work expired', value: bucket.queues.rtwExpired, section: 'guards' },
    { key: 'queue-deletion', label: 'Account deletion requests', value: bucket.queues.accountDeletionRequests, section: 'accountDeletion' },
    { key: 'queue-unverified', label: 'Unverified accounts older than 24 hours', value: bucket.queues.unverifiedAccountsOlderThan24h, section: 'guards' },
  ];
}

function MetricGrid({ items, onOpenSection }: { items: Metric[]; onOpenSection?: (section: AdminSection) => void }) {
  return (
    <View style={styles.grid}>
      {items.map((item) => (
        <Pressable
          key={item.key}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}: ${item.value}`}
          onPress={() => item.section && onOpenSection?.(item.section)}
          style={styles.metricCard}
        >
          <Text style={styles.cardLabel}>{item.label}</Text>
          <Text style={styles.cardValue}>{item.value}</Text>
          {item.section ? <Text style={styles.link}>Open view →</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

/**
 * Platform Admin operational overview. Counts come from GET /admin/overview so the dashboard never
 * downloads full Guard, company or screening lists just to count them.
 */
export function AdminOverviewSection({
  refreshKey = 0,
  onOpenSection,
}: {
  refreshKey?: number;
  onOpenSection?: (section: AdminSection) => void;
}) {
  const [overview, setOverview] = useState<AdminOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setOverview(await getAdminOverview());
    } catch (nextError) {
      setError(formatApiErrorMessage(nextError, 'Unable to load the Platform Admin overview.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, refreshKey]);

  if (loading && !overview) return <Text style={styles.loading}>Loading operational overview…</Text>;
  if (error && !overview) {
    return (
      <View style={styles.errorBox}>
        <Text style={styles.error}>{error}</Text>
        <Pressable onPress={() => void load()}><Text style={styles.retry}>Retry</Text></Pressable>
      </View>
    );
  }
  if (!overview) return null;

  const demoTotal = overview.demonstration.guards.total + overview.demonstration.companies.total;

  return (
    <View style={styles.section} testID="admin-overview-section">
      <Text style={styles.heading}>Operational overview</Text>
      <Text style={styles.help}>Counts exclude demonstration records. Demonstration totals are shown separately below.</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <MetricGrid items={kpiCards(overview.operational)} onOpenSection={onOpenSection} />
      <Text style={styles.heading}>Actions requiring attention</Text>
      <MetricGrid items={attentionCards(overview.operational)} onOpenSection={onOpenSection} />
      <Text style={styles.heading}>Demonstration records</Text>
      <Text style={styles.help}>
        {demoTotal === 0
          ? 'No demonstration guards or companies are designated.'
          : `${overview.demonstration.guards.total} demonstration guard${overview.demonstration.guards.total === 1 ? '' : 's'} · ${overview.demonstration.companies.total} demonstration compan${overview.demonstration.companies.total === 1 ? 'y' : 'ies'}.`}
      </Text>
      {demoTotal > 0 ? (
        <>
          <MetricGrid items={kpiCards(overview.demonstration)} onOpenSection={onOpenSection} />
          <MetricGrid items={attentionCards(overview.demonstration)} onOpenSection={onOpenSection} />
        </>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 14 },
  heading: { color: colors.textPrimary, fontSize: 18, fontWeight: '800' },
  help: { color: colors.textSecondary, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  metricCard: { minWidth: 205, flexGrow: 1, backgroundColor: colors.card, borderColor: colors.border, borderWidth: 1, borderRadius: 16, padding: 20 },
  cardLabel: { color: colors.textSecondary, fontWeight: '700' },
  cardValue: { color: colors.textPrimary, fontSize: 30, fontWeight: '800', marginTop: 8 },
  link: { color: colors.primaryNavy, fontWeight: '700', marginTop: 12 },
  loading: { color: colors.textSecondary, paddingVertical: 16 },
  errorBox: { borderWidth: 1, borderColor: colors.dangerBorder, backgroundColor: colors.dangerSurface, borderRadius: 10, padding: 14, gap: 7 },
  error: { color: colors.danger },
  retry: { color: colors.primaryNavy, fontWeight: '800' },
});
