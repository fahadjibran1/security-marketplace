import { GuardApprovalStatus, GuardProfile } from './entities/guard-profile.entity';
import { UserStatus } from '../user/entities/user.entity';
import { AdminGuardListFilter } from './dto/admin-guard-list-query.dto';
import { isAdminGuardProfileComplete } from './guard-profile-completeness';

export function matchesAdminGuardListFilter(guard: GuardProfile, filter: AdminGuardListFilter | undefined): boolean {
  const wanted = filter ?? 'all';
  if (wanted === 'all') return true;
  if (wanted === 'unverified_email') return guard.user?.isEmailVerified !== true;
  if (wanted === 'incomplete_profile') return !isAdminGuardProfileComplete(guard);
  if (wanted === 'pending') return guard.approvalStatus === GuardApprovalStatus.PENDING;
  if (wanted === 'active') {
    return guard.approvalStatus === GuardApprovalStatus.APPROVED && guard.user?.status === UserStatus.ACTIVE;
  }
  if (wanted === 'suspended') {
    return guard.approvalStatus === GuardApprovalStatus.SUSPENDED || guard.user?.status === UserStatus.SUSPENDED;
  }
  return true;
}
