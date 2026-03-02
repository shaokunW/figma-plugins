import type {
  ApplyReport,
  ApplySpecPayload,
  CanonicalNode,
  CanonicalSpec,
  ConnectionConfig,
  MainToUiMessage,
  UiToMainMessage,
} from './types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isString(value: unknown): value is string {
  return typeof value === 'string';
}

function isSizeMode(value: unknown): value is 'FIXED' | 'HUG' | 'FILL' {
  return value === 'FIXED' || value === 'HUG' || value === 'FILL';
}

function isLayoutMode(value: unknown): value is 'NONE' | 'HORIZONTAL' | 'VERTICAL' {
  return value === 'NONE' || value === 'HORIZONTAL' || value === 'VERTICAL';
}

function isAlignPrimary(value: unknown): value is 'MIN' | 'CENTER' | 'MAX' | 'SPACE_BETWEEN' {
  return value === 'MIN' || value === 'CENTER' || value === 'MAX' || value === 'SPACE_BETWEEN';
}

function isAlignCounter(value: unknown): value is 'MIN' | 'CENTER' | 'MAX' | 'BASELINE' {
  return value === 'MIN' || value === 'CENTER' || value === 'MAX' || value === 'BASELINE';
}

function isSolidFill(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }

  return (
    value.type === 'SOLID' &&
    isString(value.color) &&
    (value.visible === undefined || typeof value.visible === 'boolean') &&
    (value.opacity === undefined || isFiniteNumber(value.opacity))
  );
}

function isCanonicalNode(value: unknown): value is CanonicalNode {
  if (!isRecord(value) || !isString(value.id) || !isString(value.type)) {
    return false;
  }

  if (value.type !== 'FRAME' && value.type !== 'RECTANGLE' && value.type !== 'TEXT') {
    return false;
  }

  if (value.name !== undefined && !isString(value.name)) {
    return false;
  }

  if (value.managed !== undefined && typeof value.managed !== 'boolean') {
    return false;
  }

  if (value.content !== undefined && !isString(value.content)) {
    return false;
  }

  if (value.children !== undefined) {
    if (!Array.isArray(value.children)) {
      return false;
    }

    for (const child of value.children) {
      if (!isCanonicalNode(child)) {
        return false;
      }
    }
  }

  if (value.layout !== undefined) {
    if (!isRecord(value.layout)) {
      return false;
    }

    if (value.layout.mode !== undefined && !isLayoutMode(value.layout.mode)) {
      return false;
    }

    if (value.layout.gap !== undefined && !isFiniteNumber(value.layout.gap)) {
      return false;
    }

    if (value.layout.primaryAlign !== undefined && !isAlignPrimary(value.layout.primaryAlign)) {
      return false;
    }

    if (value.layout.counterAlign !== undefined && !isAlignCounter(value.layout.counterAlign)) {
      return false;
    }

    if (
      value.layout.strokesIncludedInLayout !== undefined &&
      typeof value.layout.strokesIncludedInLayout !== 'boolean'
    ) {
      return false;
    }

    if (value.layout.padding !== undefined) {
      if (!isRecord(value.layout.padding)) {
        return false;
      }

      const { top, right, bottom, left } = value.layout.padding;
      if (
        (top !== undefined && !isFiniteNumber(top)) ||
        (right !== undefined && !isFiniteNumber(right)) ||
        (bottom !== undefined && !isFiniteNumber(bottom)) ||
        (left !== undefined && !isFiniteNumber(left))
      ) {
        return false;
      }
    }

    if (value.layout.sizing !== undefined) {
      if (!isRecord(value.layout.sizing)) {
        return false;
      }

      const checkSize = (sizeValue: unknown): boolean => {
        if (!isRecord(sizeValue) || !isSizeMode(sizeValue.mode)) {
          return false;
        }

        if (sizeValue.mode === 'FIXED' && !isFiniteNumber(sizeValue.value)) {
          return false;
        }

        if (sizeValue.value !== undefined && !isFiniteNumber(sizeValue.value)) {
          return false;
        }

        return true;
      };

      if (value.layout.sizing.width !== undefined && !checkSize(value.layout.sizing.width)) {
        return false;
      }

      if (value.layout.sizing.height !== undefined && !checkSize(value.layout.sizing.height)) {
        return false;
      }
    }
  }

  if (value.style !== undefined) {
    if (!isRecord(value.style)) {
      return false;
    }

    if (value.style.fills !== undefined) {
      if (!Array.isArray(value.style.fills) || !value.style.fills.every((fill) => isSolidFill(fill))) {
        return false;
      }
    }

    if (value.style.cornerRadius !== undefined && !isFiniteNumber(value.style.cornerRadius)) {
      return false;
    }

    if (value.style.opacity !== undefined && !isFiniteNumber(value.style.opacity)) {
      return false;
    }

    if (value.style.strokes !== undefined) {
      if (!isRecord(value.style.strokes) || !isString(value.style.strokes.color)) {
        return false;
      }

      if (value.style.strokes.weight !== undefined && !isFiniteNumber(value.style.strokes.weight)) {
        return false;
      }

      if (
        value.style.strokes.align !== undefined &&
        value.style.strokes.align !== 'CENTER' &&
        value.style.strokes.align !== 'INSIDE' &&
        value.style.strokes.align !== 'OUTSIDE'
      ) {
        return false;
      }
    }

    if (value.style.effects !== undefined) {
      if (!Array.isArray(value.style.effects)) {
        return false;
      }

      for (const effect of value.style.effects) {
        if (!isRecord(effect)) {
          return false;
        }

        if (effect.type !== 'DROP_SHADOW' && effect.type !== 'INNER_SHADOW') {
          return false;
        }

        if (!isString(effect.color)) {
          return false;
        }

        if (effect.offset !== undefined) {
          if (!isRecord(effect.offset)) {
            return false;
          }

          if (
            (effect.offset.x !== undefined && !isFiniteNumber(effect.offset.x)) ||
            (effect.offset.y !== undefined && !isFiniteNumber(effect.offset.y))
          ) {
            return false;
          }
        }

        if (
          (effect.blur !== undefined && !isFiniteNumber(effect.blur)) ||
          (effect.spread !== undefined && !isFiniteNumber(effect.spread)) ||
          (effect.visible !== undefined && typeof effect.visible !== 'boolean')
        ) {
          return false;
        }
      }
    }
  }

  if (value.text !== undefined) {
    if (!isRecord(value.text)) {
      return false;
    }

    if (value.text.font !== undefined) {
      if (!isRecord(value.text.font) || !isString(value.text.font.family) || !isString(value.text.font.style)) {
        return false;
      }
    }

    if (
      (value.text.size !== undefined && !isFiniteNumber(value.text.size)) ||
      (value.text.lineHeight !== undefined && !isFiniteNumber(value.text.lineHeight)) ||
      (value.text.letterSpacing !== undefined && !isFiniteNumber(value.text.letterSpacing))
    ) {
      return false;
    }

    if (value.text.fills !== undefined) {
      if (!Array.isArray(value.text.fills) || !value.text.fills.every((fill) => isSolidFill(fill))) {
        return false;
      }
    }
  }

  return true;
}

function isCanonicalSpec(value: unknown): value is CanonicalSpec {
  if (!isRecord(value)) {
    return false;
  }

  if (value.version !== 1) {
    return false;
  }

  if (!isRecord(value.mount) || !isString(value.mount.name) || typeof value.mount.reuse !== 'boolean') {
    return false;
  }

  if (value.mount.prune !== undefined && typeof value.mount.prune !== 'boolean') {
    return false;
  }

  return isCanonicalNode(value.root);
}

function isConnectionConfig(value: unknown): value is ConnectionConfig {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isString(value.baseUrl) &&
    isString(value.token) &&
    (value.mountStrategy === 'USE_SELECTION' || value.mountStrategy === 'CREATE_OR_REUSE_ROOT')
  );
}

function isSourceMap(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) {
    return false;
  }

  return Object.values(value).every((entry) => typeof entry === 'string');
}

function isApplySpecPayload(value: unknown): value is ApplySpecPayload {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isFiniteNumber(value.specVersion) &&
    isCanonicalSpec(value.canonicalAst) &&
    isSourceMap(value.sourceMap)
  );
}

export function parseUiToMainMessage(value: unknown): UiToMainMessage | null {
  if (!isRecord(value) || !isString(value.type)) {
    return null;
  }

  if (value.type === 'GET_STATUS') {
    return { type: 'GET_STATUS' };
  }

  if (value.type === 'SET_CONNECTION_CONFIG' && isConnectionConfig(value.payload)) {
    return {
      type: 'SET_CONNECTION_CONFIG',
      payload: value.payload,
    };
  }

  if (value.type === 'APPLY_SPEC_NOW' && isApplySpecPayload(value.payload)) {
    return {
      type: 'APPLY_SPEC_NOW',
      payload: value.payload,
    };
  }

  return null;
}

function isApplyReport(value: unknown): value is ApplyReport {
  if (!isRecord(value)) {
    return false;
  }

  return (
    isFiniteNumber(value.specVersion) &&
    isString(value.mountNodeId) &&
    isString(value.startedAt) &&
    isString(value.finishedAt) &&
    isFiniteNumber(value.durationMs) &&
    isRecord(value.summary) &&
    isFiniteNumber(value.summary.created) &&
    isFiniteNumber(value.summary.updated) &&
    isFiniteNumber(value.summary.skipped) &&
    isFiniteNumber(value.summary.failed) &&
    isFiniteNumber(value.summary.deleted) &&
    isFiniteNumber(value.summary.degraded) &&
    Array.isArray(value.failures) &&
    Array.isArray(value.degradations) &&
    Array.isArray(value.skipped)
  );
}

export function isMainToUiMessage(value: unknown): value is MainToUiMessage {
  if (!isRecord(value) || !isString(value.type) || !('payload' in value)) {
    return false;
  }

  if (value.type === 'STATUS') {
    return (
      isRecord(value.payload) &&
      typeof value.payload.isBusy === 'boolean' &&
      (value.payload.mode === 'READY' || value.payload.mode === 'READ_ONLY') &&
      isConnectionConfig(value.payload.connection)
    );
  }

  if (value.type === 'APPLY_STARTED') {
    return isRecord(value.payload) && isFiniteNumber(value.payload.specVersion);
  }

  if (value.type === 'APPLY_DONE') {
    return isRecord(value.payload) && isApplyReport(value.payload.report);
  }

  if (value.type === 'APPLY_ERROR') {
    return isRecord(value.payload) && isString(value.payload.message);
  }

  return false;
}

export function isCanonicalSpecPayload(value: unknown): value is ApplySpecPayload {
  return isApplySpecPayload(value);
}
