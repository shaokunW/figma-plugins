import { useEffect, useMemo, useState } from 'react';

import { isCanonicalSpecPayload, isMainToUiMessage } from '../shared/validation';
import type {
  ApplyReport,
  ApplySpecPayload,
  ConnectionConfig,
  ServerPairResponse,
  ServerSpecResponse,
  UiToMainMessage,
} from '../shared/types';

interface UiStatus {
  tone: 'info' | 'error' | 'success';
  message: string;
}

const DEFAULT_CONNECTION: ConnectionConfig = {
  baseUrl: 'http://localhost:3210',
  token: '',
  mountStrategy: 'CREATE_OR_REUSE_ROOT',
};

function postToMain(message: UiToMainMessage): void {
  parent.postMessage({ pluginMessage: message }, '*');
}

async function readErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as { error?: string; message?: string };
    return body.error ?? body.message ?? `${response.status} ${response.statusText}`;
  } catch {
    return `${response.status} ${response.statusText}`;
  }
}

async function getSpec(connection: ConnectionConfig): Promise<ServerSpecResponse> {
  const response = await fetch(`${connection.baseUrl}/v1/spec`, {
    headers: {
      'x-uac-token': connection.token,
    },
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }

  const data = (await response.json()) as unknown;
  if (!isCanonicalSpecPayload(data)) {
    throw new Error('Server returned invalid canonical spec payload.');
  }

  return data;
}

async function postReport(connection: ConnectionConfig, report: ApplyReport): Promise<void> {
  const response = await fetch(`${connection.baseUrl}/v1/report`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-uac-token': connection.token,
    },
    body: JSON.stringify({ report }),
  });

  if (!response.ok) {
    throw new Error(await readErrorMessage(response));
  }
}

export function App(): JSX.Element {
  const [connection, setConnection] = useState<ConnectionConfig>(DEFAULT_CONNECTION);
  const [isBusy, setIsBusy] = useState(false);
  const [mode, setMode] = useState<'READY' | 'READ_ONLY'>('READY');
  const [specVersion, setSpecVersion] = useState<number | null>(null);
  const [latestReport, setLatestReport] = useState<ApplyReport | null>(null);
  const [status, setStatus] = useState<UiStatus>({
    tone: 'info',
    message: 'Ready. Pair with local server, then apply spec.',
  });

  useEffect(() => {
    const handleMessage = (event: MessageEvent<{ pluginMessage?: unknown }>): void => {
      const pluginMessage = event.data?.pluginMessage;
      if (!isMainToUiMessage(pluginMessage)) {
        return;
      }

      switch (pluginMessage.type) {
        case 'STATUS': {
          setIsBusy(pluginMessage.payload.isBusy);
          setMode(pluginMessage.payload.mode);
          break;
        }
        case 'APPLY_STARTED': {
          setStatus({ tone: 'info', message: `Applying spec version ${pluginMessage.payload.specVersion}...` });
          break;
        }
        case 'APPLY_DONE': {
          const report = pluginMessage.payload.report;
          setLatestReport(report);
          setSpecVersion(report.specVersion);
          setStatus({
            tone: 'success',
            message: `Apply done in ${report.durationMs}ms. Created ${report.summary.created}, updated ${report.summary.updated}, failed ${report.summary.failed}.`,
          });

          void postReport(connection, report).catch((error: unknown) => {
            const message = error instanceof Error ? error.message : 'Failed to post apply report.';
            setStatus({ tone: 'error', message: `Applied in Figma, but report upload failed: ${message}` });
          });
          break;
        }
        case 'APPLY_ERROR': {
          setStatus({ tone: 'error', message: pluginMessage.payload.message });
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener('message', handleMessage);
    postToMain({ type: 'GET_STATUS' });

    return () => {
      window.removeEventListener('message', handleMessage);
    };
  }, [connection]);

  useEffect(() => {
    postToMain({
      type: 'SET_CONNECTION_CONFIG',
      payload: connection,
    });
  }, [connection]);

  const canApply = useMemo(() => {
    return !isBusy && mode === 'READY' && connection.token.trim().length > 0;
  }, [connection.token, isBusy, mode]);

  const onPair = async (): Promise<void> => {
    try {
      setStatus({ tone: 'info', message: 'Requesting pairing token...' });
      const response = await fetch(`${connection.baseUrl}/v1/pair`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ client: 'figma-plugin' }),
      });

      if (!response.ok) {
        throw new Error(await readErrorMessage(response));
      }

      const body = (await response.json()) as ServerPairResponse;
      setConnection((current) => ({ ...current, token: body.token }));
      setStatus({ tone: 'success', message: `Paired successfully at ${new Date(body.issuedAt).toLocaleTimeString()}.` });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to pair with local server.';
      setStatus({ tone: 'error', message });
    }
  };

  const onCheckConnection = async (): Promise<void> => {
    try {
      setStatus({ tone: 'info', message: 'Checking connection...' });
      const response = await fetch(`${connection.baseUrl}/v1/spec`, {
        headers: {
          'x-uac-token': connection.token,
        },
      });

      if (response.status === 404) {
        setStatus({ tone: 'success', message: 'Server reachable. No spec has been uploaded yet.' });
        return;
      }

      if (!response.ok) {
        throw new Error(await readErrorMessage(response));
      }

      const data = (await response.json()) as ApplySpecPayload;
      setSpecVersion(data.specVersion);
      setStatus({ tone: 'success', message: `Connected. Latest spec version is ${data.specVersion}.` });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Connection check failed.';
      setStatus({ tone: 'error', message });
    }
  };

  const onApplyNow = async (): Promise<void> => {
    try {
      setStatus({ tone: 'info', message: 'Fetching canonical spec from localhost...' });
      const specPayload = await getSpec(connection);
      setSpecVersion(specPayload.specVersion);
      postToMain({
        type: 'APPLY_SPEC_NOW',
        payload: specPayload,
      });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'Failed to fetch spec.';
      setStatus({ tone: 'error', message });
    }
  };

  const onCopyReport = async (): Promise<void> => {
    if (!latestReport) {
      return;
    }

    const reportText = JSON.stringify(latestReport, null, 2);
    try {
      await navigator.clipboard.writeText(reportText);
      setStatus({ tone: 'success', message: 'Last report copied to clipboard.' });
    } catch {
      setStatus({ tone: 'error', message: 'Clipboard write failed. Copy report from text area.' });
    }
  };

  return (
    <main className="app">
      <section className="card">
        <h1>UI-as-Code Render Bridge</h1>
        <p>Local-first bridge for canonical AST apply into the current Figma file.</p>
      </section>

      <section className="card grid">
        <h2>Connection</h2>

        <div className="row">
          <label htmlFor="base-url">Server URL</label>
          <input
            id="base-url"
            value={connection.baseUrl}
            onChange={(event) => setConnection((current) => ({ ...current, baseUrl: event.target.value.trim() }))}
          />
        </div>

        <div className="row">
          <label htmlFor="token">Pairing Token</label>
          <input
            id="token"
            value={connection.token}
            onChange={(event) => setConnection((current) => ({ ...current, token: event.target.value.trim() }))}
            placeholder="Click Pair to auto-fill"
          />
        </div>

        <div className="row">
          <label htmlFor="mount-strategy">Mount Strategy</label>
          <select
            id="mount-strategy"
            value={connection.mountStrategy}
            onChange={(event) =>
              setConnection((current) => ({
                ...current,
                mountStrategy: event.target.value as ConnectionConfig['mountStrategy'],
              }))
            }
          >
            <option value="CREATE_OR_REUSE_ROOT">Create / Reuse Root</option>
            <option value="USE_SELECTION">Use Selection</option>
          </select>
        </div>

        <div className="actions">
          <button type="button" onClick={() => void onPair()} disabled={isBusy}>
            Pair
          </button>
          <button type="button" className="secondary" onClick={() => void onCheckConnection()} disabled={isBusy}>
            Check
          </button>
          <button type="button" className="ghost" onClick={() => void onApplyNow()} disabled={!canApply}>
            Apply Now
          </button>
        </div>
      </section>

      <section className="card">
        <h2>Status</h2>
        <div className="kv">
          <span>Plugin Mode</span>
          <code>{mode}</code>
          <span>Busy</span>
          <code>{String(isBusy)}</code>
          <span>Spec Version</span>
          <code>{specVersion === null ? 'N/A' : specVersion}</code>
          <span>Mount Strategy</span>
          <code>{connection.mountStrategy}</code>
        </div>
        <p className={`status ${status.tone === 'error' ? 'error' : status.tone === 'success' ? 'success' : ''}`}>
          {status.message}
        </p>
      </section>

      <section className="card grid">
        <h2>Last Apply Report</h2>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => void onCopyReport()} disabled={!latestReport}>
            Copy Report
          </button>
        </div>
        <textarea readOnly value={latestReport ? JSON.stringify(latestReport, null, 2) : 'No apply report yet.'} />
      </section>
    </main>
  );
}
