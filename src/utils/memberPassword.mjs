// Check the encoded size before sending a new password to the CMS.
export function exceedsPasswordLimit(value) {
  return value.length > 64 || new TextEncoder().encode(value).length > 72
}
