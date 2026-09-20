export function safeEncodedText(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let result = "t";
  for (const byte of bytes) result += byte.toString(16).padStart(2, "0");
  return result;
}
