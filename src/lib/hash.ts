const hex = (digest: ArrayBuffer) => Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
export async function sha256(blob: Blob): Promise<string> { return hex(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())); }
export async function sha256Text(text: string): Promise<string> { return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
