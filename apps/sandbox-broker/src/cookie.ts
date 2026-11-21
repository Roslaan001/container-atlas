// Signed cookies (HMAC-SHA256), so the broker needs no session table. Web Crypto only, so this runs
// unchanged in Workers and in Node's test runner.

const enc = new TextEncoder();

function b64url(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s: string): Uint8Array {
	const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
	return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function key(secret: string): Promise<CryptoKey> {
	return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

export async function hmacHex(secret: string, body: string): Promise<string> {
	const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)));
	return [...sig].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Constant-time comparison of two hex strings. */
export function sameHex(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let diff = 0;
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return diff === 0;
}

export async function sign<T extends object>(payload: T, secret: string, ttlSeconds: number, now = Date.now()): Promise<string> {
	const body = b64url(enc.encode(JSON.stringify({ ...payload, exp: now + ttlSeconds * 1000 })));
	const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await key(secret), enc.encode(body)));
	return `${body}.${b64url(sig)}`;
}

export async function verify<T>(token: string | undefined, secret: string, now = Date.now()): Promise<T | null> {
	if (!token) return null;
	const [body, sig] = token.split('.');
	if (!body || !sig) return null;
	try {
		const ok = await crypto.subtle.verify('HMAC', await key(secret), fromB64url(sig), enc.encode(body));
		if (!ok) return null;
		const data = JSON.parse(new TextDecoder().decode(fromB64url(body)));
		return typeof data.exp === 'number' && data.exp > now ? (data as T) : null;
	} catch {
		return null;
	}
}

export function readCookie(header: string | null, name: string): string | undefined {
	for (const part of (header ?? '').split(';')) {
		const [k, ...v] = part.trim().split('=');
		if (k === name) return v.join('=');
	}
	return undefined;
}

export function cookie(name: string, value: string, maxAge: number): string {
	return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
