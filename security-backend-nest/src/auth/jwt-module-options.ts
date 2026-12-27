import { ConfigService } from '@nestjs/config';
import { JwtModuleOptions, JwtSignOptions } from '@nestjs/jwt';

// Retain the existing environment string and jsonwebtoken duration semantics.
// The narrower type matches the current JWT library API; no coercion or lifetime change.
export function createJwtModuleOptions(config: ConfigService): JwtModuleOptions {
  return {
    secret: config.get<string>('JWT_SECRET', 'super-secret-change-me'),
    signOptions: {
      expiresIn: config.get<NonNullable<JwtSignOptions['expiresIn']>>('JWT_EXPIRES_IN', '1d'),
    },
  };
}
