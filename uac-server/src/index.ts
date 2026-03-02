import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { parse as parseYaml } from 'yaml';

import { canonicalizeInput } from './canonicalize.js';
import { getLatestReport, getStoredSpec, saveLatestReport, saveSpec } from './storage.js';
import { getToken, issueToken, validateToken } from './token.js';
import type { ApplyReport, StoredSpec } from './types.js';

const HOST = process.env.UAC_HOST ?? '127.0.0.1';
const PORT = Number(process.env.UAC_PORT ?? '3210');

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'content-type,x-uac-token',
};

function sendJson(response: ServerResponse, statusCode: number, payload: unknown): void {
  response.writeHead(statusCode, {
    ...CORS_HEADERS,
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of request) {
    if (typeof chunk === 'string') {
      chunks.push(Buffer.from(chunk));
    } else {
      chunks.push(chunk);
    }

    const totalLength = chunks.reduce((sum, item) => sum + item.byteLength, 0);
    if (totalLength > 5 * 1024 * 1024) {
      throw new Error('Request body too large (max 5MB).');
    }
  }

  if (chunks.length === 0) {
    return {};
  }

  const rawBody = Buffer.concat(chunks).toString('utf8');
  if (rawBody.trim().length === 0) {
    return {};
  }

  return JSON.parse(rawBody) as unknown;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isApplyReport(value: unknown): value is ApplyReport {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.specVersion === 'number' &&
    typeof value.mountNodeId === 'string' &&
    typeof value.startedAt === 'string' &&
    typeof value.finishedAt === 'string' &&
    typeof value.durationMs === 'number' &&
    isRecord(value.summary) &&
    typeof value.summary.created === 'number' &&
    typeof value.summary.updated === 'number' &&
    typeof value.summary.skipped === 'number' &&
    typeof value.summary.failed === 'number' &&
    typeof value.summary.deleted === 'number' &&
    typeof value.summary.degraded === 'number' &&
    Array.isArray(value.failures) &&
    Array.isArray(value.degradations) &&
    Array.isArray(value.skipped)
  );
}

function isAuthorized(request: IncomingMessage): boolean {
  const providedToken = request.headers['x-uac-token'];
  if (Array.isArray(providedToken)) {
    return false;
  }

  return validateToken(providedToken);
}

function authorize(request: IncomingMessage, response: ServerResponse): boolean {
  if (!isAuthorized(request)) {
    sendJson(response, 401, {
      error: 'Unauthorized. Missing or invalid x-uac-token.',
    });
    return false;
  }

  return true;
}

async function handleGetSpec(response: ServerResponse): Promise<void> {
  const spec = getStoredSpec();
  if (!spec) {
    sendJson(response, 404, { error: 'No spec is currently uploaded.' });
    return;
  }

  sendJson(response, 200, spec);
}

async function handlePostSpec(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJsonBody(request);
  if (!isRecord(body)) {
    sendJson(response, 400, { error: 'Request body must be a JSON object.' });
    return;
  }

  let input: unknown;

  if (typeof body.yaml === 'string') {
    try {
      input = parseYaml(body.yaml);
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : 'YAML parse failed';
      sendJson(response, 400, {
        error: `YAML parse error: ${message}`,
      });
      return;
    }
  } else if ('ast' in body) {
    input = body.ast;
  } else {
    sendJson(response, 400, {
      error: 'Provide either { yaml: string } or { ast: object } in request body.',
    });
    return;
  }

  const canonicalized = canonicalizeInput(input);
  if (!canonicalized.ok) {
    sendJson(response, 400, {
      error: 'Validation failed.',
      issues: canonicalized.issues,
    });
    return;
  }

  const previousSpec = getStoredSpec();
  const nextSpecVersion = (previousSpec?.specVersion ?? 0) + 1;

  const storedSpec: StoredSpec = {
    specVersion: nextSpecVersion,
    canonicalAst: canonicalized.canonicalAst,
    sourceMap: canonicalized.sourceMap,
  };

  saveSpec(storedSpec);
  sendJson(response, 200, {
    ok: true,
    specVersion: nextSpecVersion,
    issues: [],
  });
}

async function handlePostReport(request: IncomingMessage, response: ServerResponse): Promise<void> {
  const body = await readJsonBody(request);
  if (!isRecord(body) || !isApplyReport(body.report)) {
    sendJson(response, 400, {
      error: 'Invalid report payload. Expected { report: ApplyReport }.',
    });
    return;
  }

  saveLatestReport(body.report);
  sendJson(response, 200, { ok: true });
}

async function routeRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
  if (!request.url || !request.method) {
    sendJson(response, 400, { error: 'Malformed request.' });
    return;
  }

  const url = new URL(request.url, `http://${HOST}:${PORT}`);

  if (request.method === 'OPTIONS') {
    response.writeHead(204, CORS_HEADERS);
    response.end();
    return;
  }

  if (request.method === 'POST' && url.pathname === '/v1/pair') {
    const pairResult = issueToken();
    sendJson(response, 200, pairResult);
    return;
  }

  if (
    url.pathname === '/v1/spec' ||
    url.pathname === '/v1/report/latest' ||
    url.pathname === '/v1/report'
  ) {
    if (!authorize(request, response)) {
      return;
    }
  }

  if (request.method === 'GET' && url.pathname === '/v1/spec') {
    await handleGetSpec(response);
    return;
  }

  if (request.method === 'POST' && url.pathname === '/v1/spec') {
    await handlePostSpec(request, response);
    return;
  }

  if (request.method === 'GET' && url.pathname === '/v1/report/latest') {
    sendJson(response, 200, {
      report: getLatestReport(),
    });
    return;
  }

  if (request.method === 'POST' && url.pathname === '/v1/report') {
    await handlePostReport(request, response);
    return;
  }

  sendJson(response, 404, { error: 'Not found.' });
}

const initialToken = getToken();
process.stdout.write(`[uac-server] starting on http://${HOST}:${PORT}\n`);
process.stdout.write(`[uac-server] initial token: ${initialToken}\n`);

const server = createServer((request, response) => {
  void routeRequest(request, response).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : 'Unknown server error';
    process.stderr.write(`[uac-server] request error: ${message}\n`);
    sendJson(response, 500, {
      error: 'Internal server error.',
      message,
    });
  });
});

server.listen(PORT, HOST);
