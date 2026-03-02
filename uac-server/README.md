# UAC Side Server

Local server that validates YAML/AST, canonicalizes UI spec, and stores latest apply report.

## Scripts

```bash
npm run dev
npm run typecheck
npm run test
npm run build
```

## Defaults

- Host: `127.0.0.1`
- Port: `3210`
- Token auth header: `x-uac-token`

## API

- `POST /v1/pair` -> issue token
- `POST /v1/spec` -> upload `{ yaml }` or `{ ast }`
- `GET /v1/spec` -> latest canonical AST bundle
- `POST /v1/report` -> save plugin apply report
- `GET /v1/report/latest` -> fetch latest report

CORS is set to `Access-Control-Allow-Origin: *` for plugin iframe origin compatibility.
