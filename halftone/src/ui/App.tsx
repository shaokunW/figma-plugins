import { useEffect, useMemo, useState } from 'react';

import type {
  CenterMode,
  GenerateHalftonePayload,
  MainToUiMessage,
  SelectionInfoPayload,
  UiColor,
  UiToMainMessage,
} from '../shared/types';

const DEFAULT_SELECTION_INFO: SelectionInfoPayload = {
  supported: false,
  reason: 'NONE_SELECTED',
};

type StatusTone = 'info' | 'success' | 'error';

interface StatusState {
  tone: StatusTone;
  message: string;
}

function postToMain(message: UiToMainMessage): void {
  parent.postMessage({ pluginMessage: message }, '*');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isMainToUiMessage(value: unknown): value is MainToUiMessage {
  if (!isRecord(value) || typeof value.type !== 'string' || !('payload' in value)) {
    return false;
  }

  switch (value.type) {
    case 'SELECTION_INFO':
      return isRecord(value.payload) && typeof value.payload.supported === 'boolean';
    case 'GENERATE_SUCCESS':
      return (
        isRecord(value.payload) &&
        typeof value.payload.nodeId === 'string' &&
        typeof value.payload.dotCount === 'number' &&
        typeof value.payload.elapsedMs === 'number'
      );
    case 'GENERATE_ERROR':
      return isRecord(value.payload) && typeof value.payload.message === 'string';
    default:
      return false;
  }
}

function parseNumberInput(inputValue: string, fallbackValue: number): number {
  const parsed = Number(inputValue);
  return Number.isFinite(parsed) ? parsed : fallbackValue;
}

function hexToUiColor(hex: string, alpha: number): UiColor {
  const normalizedHex = hex.startsWith('#') ? hex.slice(1) : hex;
  const expandedHex =
    normalizedHex.length === 3
      ? normalizedHex
          .split('')
          .map((char) => `${char}${char}`)
          .join('')
      : normalizedHex;

  const hexValue = expandedHex.padEnd(6, '0').slice(0, 6);
  const red = parseInt(hexValue.slice(0, 2), 16) / 255;
  const green = parseInt(hexValue.slice(2, 4), 16) / 255;
  const blue = parseInt(hexValue.slice(4, 6), 16) / 255;

  return {
    r: red,
    g: green,
    b: blue,
    a: Math.max(0, Math.min(alpha, 1)),
  };
}

function describeSelection(selectionInfo: SelectionInfoPayload): string {
  if (selectionInfo.supported) {
    const shape = selectionInfo.shapeType === 'ELLIPSE' ? 'Ellipse' : 'Rectangle';
    const name = selectionInfo.nodeName ?? 'Unnamed';
    const bounds = selectionInfo.bounds
      ? `${Math.round(selectionInfo.bounds.width)} x ${Math.round(selectionInfo.bounds.height)} px`
      : 'Unknown size';
    return `${shape} selected: ${name} (${bounds})`;
  }

  switch (selectionInfo.reason) {
    case 'NONE_SELECTED':
      return 'Select one rectangle or ellipse to enable generation.';
    case 'MULTIPLE_SELECTED':
      return 'Select exactly one rectangle or ellipse.';
    case 'UNSUPPORTED_TYPE':
      return 'Only rectangle and ellipse nodes are supported.';
    case 'ZERO_SIZE':
      return 'Selected node has zero size and cannot be processed.';
    default:
      return 'Selection is not ready.';
  }
}

function validateInputs(params: {
  spacingPx: number;
  minDotPx: number;
  maxDotPx: number;
  centerMode: CenterMode;
  centerX: number;
  centerY: number;
}): string | null {
  const { spacingPx, minDotPx, maxDotPx, centerMode, centerX, centerY } = params;

  if (spacingPx <= 0) {
    return 'Spacing must be greater than 0.';
  }

  if (minDotPx < 0) {
    return 'Minimum dot size must be 0 or greater.';
  }

  if (maxDotPx <= 0) {
    return 'Maximum dot size must be greater than 0.';
  }

  if (minDotPx > maxDotPx) {
    return 'Minimum dot size cannot exceed maximum dot size.';
  }

  if (centerMode === 'CUSTOM') {
    if (centerX < 0 || centerX > 1 || centerY < 0 || centerY > 1) {
      return 'Custom center values must be between 0 and 1.';
    }
  }

  return null;
}

export function App(): JSX.Element {
  const [selectionInfo, setSelectionInfo] = useState<SelectionInfoPayload>(DEFAULT_SELECTION_INFO);
  const [spacingPx, setSpacingPx] = useState<number>(14);
  const [minDotPx, setMinDotPx] = useState<number>(2);
  const [maxDotPx, setMaxDotPx] = useState<number>(12);
  const [direction, setDirection] = useState<GenerateHalftonePayload['direction']>('BIG_TO_SMALL');
  const [centerMode, setCenterMode] = useState<CenterMode>('SELECTION_CENTER');
  const [centerX, setCenterX] = useState<number>(0.5);
  const [centerY, setCenterY] = useState<number>(0.5);
  const [colorHex, setColorHex] = useState<string>('#111111');
  const [colorAlpha, setColorAlpha] = useState<number>(1);
  const [replacePrevious, setReplacePrevious] = useState<boolean>(true);
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [status, setStatus] = useState<StatusState>({
    tone: 'info',
    message: 'Ready.',
  });

  useEffect(() => {
    const handleMessage = (event: MessageEvent<{ pluginMessage?: unknown }>): void => {
      const pluginMessage = event.data?.pluginMessage;
      if (!isMainToUiMessage(pluginMessage)) {
        return;
      }

      switch (pluginMessage.type) {
        case 'SELECTION_INFO': {
          setSelectionInfo(pluginMessage.payload);
          break;
        }
        case 'GENERATE_SUCCESS': {
          setIsGenerating(false);
          const spacingNote = pluginMessage.payload.spacingAdjusted
            ? ` Spacing auto-adjusted to ${pluginMessage.payload.usedSpacingPx.toFixed(2)}px.`
            : '';
          setStatus({
            tone: 'success',
            message: `Generated ${pluginMessage.payload.dotCount} dots in ${pluginMessage.payload.elapsedMs}ms.${spacingNote}`,
          });
          break;
        }
        case 'GENERATE_ERROR': {
          setIsGenerating(false);
          setStatus({
            tone: 'error',
            message: pluginMessage.payload.message,
          });
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    postToMain({ type: 'REQUEST_SELECTION_INFO' });

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, []);

  const inputError = useMemo(
    () =>
      validateInputs({
        spacingPx,
        minDotPx,
        maxDotPx,
        centerMode,
        centerX,
        centerY,
      }),
    [spacingPx, minDotPx, maxDotPx, centerMode, centerX, centerY],
  );

  const canGenerate = selectionInfo.supported && !inputError && !isGenerating;

  const onGenerate = (): void => {
    if (!selectionInfo.supported) {
      setStatus({ tone: 'error', message: 'Selection is not supported yet.' });
      return;
    }

    if (inputError) {
      setStatus({ tone: 'error', message: inputError });
      return;
    }

    const payload: GenerateHalftonePayload = {
      spacingPx,
      minDotPx,
      maxDotPx,
      direction,
      centerMode,
      customCenter: centerMode === 'CUSTOM' ? { xNorm: centerX, yNorm: centerY } : undefined,
      color: hexToUiColor(colorHex, colorAlpha),
      replacePrevious,
    };

    setIsGenerating(true);
    setStatus({ tone: 'info', message: 'Generating halftone pattern...' });
    postToMain({ type: 'GENERATE_HALFTONE', payload });
  };

  return (
    <main className="app">
      <header className="header">
        <h1>Halftone Pattern</h1>
        <p>Generate radial dot gradients from one rectangle or ellipse.</p>
      </header>

      <section className="panel">
        <h2>Selection</h2>
        <p className={selectionInfo.supported ? 'selection-ok' : 'selection-warn'}>{describeSelection(selectionInfo)}</p>
      </section>

      <section className="panel form-grid">
        <h2>Pattern</h2>

        <label>
          <span>Grid spacing (px)</span>
          <input
            type="number"
            min={0.1}
            step={0.1}
            value={spacingPx}
            onChange={(event) => setSpacingPx(parseNumberInput(event.target.value, spacingPx))}
          />
        </label>

        <label>
          <span>Min dot size (px)</span>
          <input
            type="number"
            min={0}
            step={0.1}
            value={minDotPx}
            onChange={(event) => setMinDotPx(parseNumberInput(event.target.value, minDotPx))}
          />
        </label>

        <label>
          <span>Max dot size (px)</span>
          <input
            type="number"
            min={0.1}
            step={0.1}
            value={maxDotPx}
            onChange={(event) => setMaxDotPx(parseNumberInput(event.target.value, maxDotPx))}
          />
        </label>

        <label>
          <span>Gradient direction</span>
          <select value={direction} onChange={(event) => setDirection(event.target.value as GenerateHalftonePayload['direction'])}>
            <option value="BIG_TO_SMALL">Center big to edge small</option>
            <option value="SMALL_TO_BIG">Center small to edge big</option>
          </select>
        </label>

        <label>
          <span>Center mode</span>
          <select value={centerMode} onChange={(event) => setCenterMode(event.target.value as CenterMode)}>
            <option value="SELECTION_CENTER">Selection center</option>
            <option value="CUSTOM">Custom center</option>
          </select>
        </label>

        {centerMode === 'CUSTOM' ? (
          <>
            <label>
              <span>Center X (0..1)</span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={centerX}
                onChange={(event) => setCenterX(parseNumberInput(event.target.value, centerX))}
              />
            </label>
            <label>
              <span>Center Y (0..1)</span>
              <input
                type="number"
                min={0}
                max={1}
                step={0.01}
                value={centerY}
                onChange={(event) => setCenterY(parseNumberInput(event.target.value, centerY))}
              />
            </label>
          </>
        ) : null}

        <label>
          <span>Dot color</span>
          <input type="color" value={colorHex} onChange={(event) => setColorHex(event.target.value)} />
        </label>

        <label>
          <span>Dot alpha (0..1)</span>
          <input
            type="number"
            min={0}
            max={1}
            step={0.01}
            value={colorAlpha}
            onChange={(event) => setColorAlpha(parseNumberInput(event.target.value, colorAlpha))}
          />
        </label>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={replacePrevious}
            onChange={(event) => setReplacePrevious(event.target.checked)}
          />
          <span>Replace previous output for this source</span>
        </label>
      </section>

      {inputError ? <p className="input-error">{inputError}</p> : null}

      <button type="button" disabled={!canGenerate} onClick={onGenerate}>
        {isGenerating ? 'Generating...' : 'Generate Halftone'}
      </button>

      <footer className={`status status-${status.tone}`}>{status.message}</footer>
    </main>
  );
}
