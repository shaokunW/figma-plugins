import { randomBytes } from 'node:crypto';

let activeToken = randomBytes(16).toString('hex');

export function issueToken(): { token: string; issuedAt: string } {
  activeToken = randomBytes(16).toString('hex');
  return {
    token: activeToken,
    issuedAt: new Date().toISOString(),
  };
}

export function getToken(): string {
  return activeToken;
}

export function validateToken(token: string | undefined): boolean {
  if (!token) {
    return false;
  }
  return token === activeToken;
}
