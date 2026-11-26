import type { Request } from 'express';
import { z, ZodType } from 'zod';
import { HttpError } from './httpError.js';
import type { AuthUser } from '../types/user.js';

export const uuidSchema = z.string().uuid('Identifiant UUID invalide.');

export function parseInput<T>(schema: ZodType<T>, input: unknown): T {
  return schema.parse(input);
}

export function parseUuid(value: unknown): string {
  return uuidSchema.parse(value);
}

export function currentUser(req: Request): AuthUser {
  if (!req.user) {
    throw new HttpError(401, 'UNAUTHENTICATED', 'Authentification requise.');
  }
  return req.user;
}

export function isUniqueViolation(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === '23505';
}

export function iso(value: Date): string {
  return value.toISOString();
}
