import { z } from 'zod';

import type { CanonicalSpec, ValidationIssue } from './types.js';

const sizeSpecSchema = z
  .object({
    mode: z.enum(['FIXED', 'HUG', 'FILL']),
    value: z.number().finite().optional(),
  })
  .superRefine((value, ctx) => {
    if (value.mode === 'FIXED' && typeof value.value !== 'number') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'value is required when mode is FIXED',
        path: ['value'],
      });
    }
  });

const solidFillSchema = z.object({
  type: z.literal('SOLID'),
  color: z.string().min(1),
  visible: z.boolean().optional(),
  opacity: z.number().finite().optional(),
});

const nodeSchema: z.ZodType<CanonicalSpec['root'], z.ZodTypeDef, unknown> = z.lazy(() =>
  z
    .object({
      id: z.string().min(1),
      type: z.enum(['FRAME', 'RECTANGLE', 'TEXT']),
      name: z.string().min(1).optional(),
      managed: z.boolean().optional().default(true),
      layout: z
        .object({
          mode: z.enum(['NONE', 'HORIZONTAL', 'VERTICAL']).optional().default('NONE'),
          padding: z
            .object({
              top: z.number().finite().optional(),
              right: z.number().finite().optional(),
              bottom: z.number().finite().optional(),
              left: z.number().finite().optional(),
            })
            .optional(),
          gap: z.number().finite().optional(),
          primaryAlign: z.enum(['MIN', 'CENTER', 'MAX', 'SPACE_BETWEEN']).optional(),
          counterAlign: z.enum(['MIN', 'CENTER', 'MAX', 'BASELINE']).optional(),
          sizing: z
            .object({
              width: sizeSpecSchema.optional(),
              height: sizeSpecSchema.optional(),
            })
            .optional(),
          strokesIncludedInLayout: z.boolean().optional(),
        })
        .optional(),
      style: z
        .object({
          fills: z.array(solidFillSchema).optional(),
          strokes: z
            .object({
              color: z.string().min(1),
              weight: z.number().finite().optional(),
              align: z.enum(['CENTER', 'INSIDE', 'OUTSIDE']).optional(),
            })
            .optional(),
          cornerRadius: z.number().finite().optional(),
          opacity: z.number().finite().optional(),
          effects: z
            .array(
              z.object({
                type: z.enum(['DROP_SHADOW', 'INNER_SHADOW']),
                color: z.string().min(1),
                offset: z
                  .object({
                    x: z.number().finite().optional(),
                    y: z.number().finite().optional(),
                  })
                  .optional(),
                blur: z.number().finite().optional(),
                spread: z.number().finite().optional(),
                visible: z.boolean().optional(),
              }),
            )
            .optional(),
        })
        .optional(),
      text: z
        .object({
          font: z
            .object({
              family: z.string().min(1),
              style: z.string().min(1),
            })
            .optional(),
          size: z.number().finite().optional(),
          lineHeight: z.number().finite().optional(),
          letterSpacing: z.number().finite().optional(),
          fills: z.array(solidFillSchema).optional(),
        })
        .optional(),
      content: z.string().optional(),
      children: z.array(nodeSchema).optional(),
    })
    .superRefine((node, ctx) => {
      if (node.type !== 'FRAME' && node.children && node.children.length > 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${node.type} nodes cannot define children in V1`,
          path: ['children'],
        });
      }
    }),
);

const specSchema: z.ZodType<CanonicalSpec, z.ZodTypeDef, unknown> = z.object({
  version: z
    .number()
    .optional()
    .default(1)
    .refine((value) => value === 1, 'version must be 1')
    .transform(() => 1 as const),
  mount: z
    .object({
      name: z.string().min(1).optional().default('UAC_Root'),
      reuse: z.boolean().optional().default(true),
      prune: z.boolean().optional().default(false),
    })
    .optional()
    .default({ name: 'UAC_Root', reuse: true, prune: false }),
  root: nodeSchema,
});

function formatPath(path: Array<string | number>): string {
  if (path.length === 0) {
    return '$';
  }

  let result = '$';
  for (const part of path) {
    if (typeof part === 'number') {
      result += `[${part}]`;
    } else {
      result += `.${part}`;
    }
  }

  return result;
}

export function validateSpec(input: unknown):
  | { ok: true; data: CanonicalSpec }
  | { ok: false; issues: ValidationIssue[] } {
  const parsed = specSchema.safeParse(input);
  if (parsed.success) {
    return {
      ok: true,
      data: parsed.data,
    };
  }

  return {
    ok: false,
    issues: parsed.error.issues.map((issue) => ({
      path: formatPath(issue.path),
      message: issue.message,
    })),
  };
}
