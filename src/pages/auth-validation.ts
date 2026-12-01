export const usernameHint = "3–32 位字母、数字、.、_ 或 -，须以字母或数字开头";
export function usernameError(value: string) {
  return /^[A-Za-z0-9][A-Za-z0-9._-]{2,31}$/.test(value) ? "" : `用户名须为${usernameHint}。`;
}
export function passwordError(value: string) {
  const length = Array.from(value).length;
  return length >= 8 && length <= 128 && new TextEncoder().encode(value).byteLength <= 512 ? "" : "密码须为 8–128 个字符，UTF-8 编码不超过 512 字节。";
}
export function displayNameError(value: string) {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/[\p{Cc}\p{Cf}]/u.test(trimmed)) return "显示名称不能包含控制字符。";
  return Array.from(trimmed).length <= 64 ? "" : "显示名称最多为 64 个字符。";
}
