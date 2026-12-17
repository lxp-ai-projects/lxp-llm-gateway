export async function readBoundedResponse(
  response: Response,
  maxBytes: number,
): Promise<Buffer> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Provider response has no body.');
  try {
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    if (Number(response.headers.get('content-length')) > maxBytes) {
      throw new Error('Provider response exceeds the configured size limit.');
    }
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return Buffer.concat(chunks, bytes);
      bytes += value.byteLength;
      if (bytes > maxBytes)
        throw new Error('Provider response exceeds the configured size limit.');
      chunks.push(value);
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }
}
