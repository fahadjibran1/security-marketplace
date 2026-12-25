export type AdminOverviewGuardCounts = {
  total: number;
  emailVerified: number;
  emailUnverified: number;
  active: number;
  suspended: number;
  rejected: number;
  pendingApproval: number;
  incompleteProfiles: number;
};

export type AdminOverviewCompanyCounts = {
  total: number;
  pendingVerification: number;
  approved: number;
  rejected: number;
  suspended: number;
  onboarding: number;
};

export type AdminOverviewQueueCounts = {
  companyVerificationOutstanding: number;
  screeningNeedsReview: number;
  screeningAwaitingReview: number;
  screeningUnderReview: number;
  screeningRequiresAttention: number;
  siaExpiringWithin30Days: number;
  siaExpired: number;
  rtwExpiringWithin30Days: number;
  rtwExpired: number;
  accountDeletionRequests: number;
  unverifiedAccountsOlderThan24h: number;
};

export type AdminOverviewBucket = {
  guards: AdminOverviewGuardCounts;
  companies: AdminOverviewCompanyCounts;
  queues: AdminOverviewQueueCounts;
};

export type AdminOverviewResponse = {
  generatedAt: string;
  operational: AdminOverviewBucket;
  demonstration: AdminOverviewBucket;
};
