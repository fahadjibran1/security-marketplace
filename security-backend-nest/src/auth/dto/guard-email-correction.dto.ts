import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { trimEmail } from '../email-normalize';
import {
  EMAIL_CORRECTION_REASON_MAX,
  EMAIL_CORRECTION_VERIFICATION_METHODS,
  type EmailCorrectionVerificationMethod,
} from '../entities/guard-email-correction.entity';

export class LookupGuardEmailCorrectionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  q!: string;
}

export class InitiateGuardEmailCorrectionDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  userId?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  guardId?: number;

  @Transform(({ value }) => (typeof value === 'string' ? trimEmail(value) : value))
  @IsEmail()
  @MaxLength(320)
  replacementEmail!: string;

  @IsIn(EMAIL_CORRECTION_VERIFICATION_METHODS)
  verificationMethod!: EmailCorrectionVerificationMethod;

  @IsBoolean()
  identityConfirmed!: boolean;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(EMAIL_CORRECTION_REASON_MAX)
  reason!: string;
}
