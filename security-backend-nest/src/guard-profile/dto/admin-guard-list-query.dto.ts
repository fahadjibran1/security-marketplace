import { IsIn, IsOptional } from 'class-validator';

export const ADMIN_GUARD_LIST_FILTERS = [
  'all',
  'unverified_email',
  'incomplete_profile',
  'pending',
  'active',
  'suspended',
] as const;

export type AdminGuardListFilter = (typeof ADMIN_GUARD_LIST_FILTERS)[number];

export class AdminGuardListQueryDto {
  @IsOptional()
  @IsIn(ADMIN_GUARD_LIST_FILTERS as unknown as string[])
  filter?: AdminGuardListFilter;
}
