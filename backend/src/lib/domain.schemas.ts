import { z } from 'zod';
import { ENV_KEY_PATTERN } from './envFile.js';
import { uuidSchema } from './validation.js';

export const nameSchema = z.string().trim().min(1, 'Nom requis.').max(120);
export const descriptionSchema = z.string().trim().max(2000);
export const organizationRoleSchema = z.enum(['OWNER', 'ADMIN', 'MEMBER']);
export const invitationRoleSchema = z.enum(['ADMIN', 'MEMBER']);
export const projectRoleSchema = z.enum(['MANAGER', 'DEVELOPER', 'READER', 'OBSERVER']);
export const protectionLevelSchema = z.enum(['STANDARD', 'PROTECTED']);
export const classificationSchema = z.enum(['CONFIDENTIAL', 'INTERNAL']);
export const secretPermissionSchema = z.enum(['READ', 'EXPORT']);
export const scopeTypeSchema = z.enum(['ENVIRONMENT', 'SELECTED_SECRETS']);
export const durationHoursSchema = z.number().int().positive().max(8760);
export const reasonSchema = z.string().trim().min(1, 'Justification requise.').max(2000);
export const secretKeySchema = z
  .string()
  .min(1)
  .max(256)
  .regex(ENV_KEY_PATTERN, 'Nom de variable invalide.');
export const secretIdsSchema = z.array(uuidSchema).max(100);
export const permissionsSchema = z
  .array(secretPermissionSchema)
  .min(1, 'Au moins une permission est requise.')
  .max(2)
  .refine((permissions) => new Set(permissions).size === permissions.length, 'Permissions dupliquées.')
  .refine((permissions) => !permissions.includes('EXPORT') || permissions.includes('READ'), {
    message: 'EXPORT exige également READ.',
  });

const accessScopeBaseSchema = z.object({
  scopeType: scopeTypeSchema,
  secretIds: secretIdsSchema,
  permissions: permissionsSchema,
});

type ScopeInput = z.infer<typeof accessScopeBaseSchema>;

function validateAccessScope(input: ScopeInput, context: z.RefinementCtx): void {
  if (input.scopeType === 'ENVIRONMENT' && input.secretIds.length !== 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['secretIds'],
      message: 'Le périmètre ENVIRONMENT exige un tableau secretIds vide.',
    });
  }
  if (input.scopeType === 'SELECTED_SECRETS' && input.secretIds.length === 0) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['secretIds'],
      message: 'Le périmètre SELECTED_SECRETS exige au moins un secret.',
    });
  }
  if (new Set(input.secretIds).size !== input.secretIds.length) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['secretIds'],
      message: 'Identifiants de secrets dupliqués.',
    });
  }
}

export const accessScopeSchema = accessScopeBaseSchema.superRefine(validateAccessScope);

export const createOrganizationSchema = z.object({ name: nameSchema });
export const updateOrganizationSchema = z.object({ name: nameSchema });
export const transferOwnershipSchema = z.object({ userId: uuidSchema });
export const createInvitationSchema = z.object({
  email: z.string().trim().email('Email invalide.').max(320).transform((email) => email.toLowerCase()),
  proposedRole: invitationRoleSchema,
});
export const acceptInvitationSchema = z.object({ token: z.string().min(20).max(512) });
export const updateOrganizationMemberSchema = z.object({ role: organizationRoleSchema });

export const createProjectSchema = z.object({
  name: nameSchema,
  description: descriptionSchema.optional(),
});
export const updateProjectSchema = z
  .object({
    name: nameSchema.optional(),
    description: descriptionSchema.nullable().optional(),
  })
  .refine((input) => input.name !== undefined || input.description !== undefined, {
    message: 'Au moins un champ est requis.',
  });
export const addProjectMemberSchema = z.object({ userId: uuidSchema, role: projectRoleSchema });
export const updateProjectMemberSchema = z.object({ role: projectRoleSchema });
export const updateEnvironmentSchema = z.object({
  protectionLevel: protectionLevelSchema,
  maxAccessDuration: z.number().int().positive().max(8760),
  requiresApproval: z.boolean(),
});

export const createSecretSchema = z.object({
  key: secretKeySchema,
  value: z.string().max(100 * 1024, 'Valeur trop volumineuse.'),
  classification: classificationSchema.optional(),
});
export const updateSecretSchema = z
  .object({
    key: secretKeySchema.optional(),
    value: z.string().max(100 * 1024, 'Valeur trop volumineuse.').optional(),
    classification: classificationSchema.optional(),
  })
  .refine(
    (input) => input.key !== undefined || input.value !== undefined || input.classification !== undefined,
    { message: 'Au moins un champ est requis.' },
  );
export const envContentSchema = z.object({ content: z.string() });
export const importEnvSchema = envContentSchema.extend({ overwrite: z.boolean() });
export const exportSecretsSchema = z.object({ secretIds: secretIdsSchema.optional() });

export const createGrantSchema = accessScopeBaseSchema
  .extend({
    userId: uuidSchema,
    reason: reasonSchema,
    durationHours: durationHoursSchema,
  })
  .superRefine(validateAccessScope);
export const createAccessRequestSchema = accessScopeBaseSchema
  .extend({
    reason: reasonSchema,
    durationHours: durationHoursSchema,
  })
  .superRefine(validateAccessScope);
export const decideAccessRequestSchema = z
  .object({
    decision: z.enum(['APPROVED', 'REJECTED']),
    comment: z.string().trim().max(2000).optional(),
    grantedDurationHours: durationHoursSchema.optional(),
    permissions: permissionsSchema.optional(),
    secretIds: secretIdsSchema.optional(),
  })
  .superRefine((input, context) => {
    if (input.decision === 'REJECTED' && input.grantedDurationHours !== undefined) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['grantedDurationHours'],
        message: 'Durée accordée non pertinente pour un refus.',
      });
    }
  });
export const extendGrantSchema = z.object({ durationHours: durationHoursSchema });
