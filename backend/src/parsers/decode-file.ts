// Banks export UTF-8, UTF-16 and Windows-1252. TextDecoder also strips the byte-order mark.
export function decodeFile(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) {
    return new TextDecoder('utf-16le').decode(bytes);
  }
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    return new TextDecoder('utf-16be').decode(bytes);
  }

  const start = String.fromCharCode(...bytes.slice(0, 4));
  if (start === '%PDF') {
    throw new Error('PDF statements are not supported. Download the CSV or OFX/QFX export instead.');
  }
  if (start.startsWith('PK') || start === '\xd0\xcf\x11\xe0') {
    throw new Error('Excel and zip files are not supported. Save the sheet as CSV first.');
  }

  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
