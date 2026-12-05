const maxBytes = 512_000;

export async function makeCode(plan) {
  const bytes = new TextEncoder().encode(JSON.stringify(plan));
  const compressed = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate'));
  const buffer = new Uint8Array(await new Response(compressed).arrayBuffer());
  let binary = '';
  for (const byte of buffer) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export async function expandCode(code) {
  if (code.length > maxBytes || !/^[\w-]+$/.test(code)) throw Error('Invalid plan link');
  const binary = atob(code.replaceAll('-', '+').replaceAll('_', '/'));
  const packed = Uint8Array.from(binary, char => char.charCodeAt(0));
  const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const decoder = new TextDecoder('utf-8', {fatal: true});
  let size = 0;
  let json = '';
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.length;
    if (size > maxBytes) {
      await reader.cancel();
      throw Error('Plan link is too large');
    }
    json += decoder.decode(value, {stream: true});
  }
  return JSON.parse(json + decoder.decode());
}
