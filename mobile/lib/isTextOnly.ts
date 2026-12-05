/** True when children are only strings and numbers (as interpolated JSX text is, in an array), so a <Text> must wrap them. */
export function isTextOnly(children: unknown): boolean {
  return Array.isArray(children) ? children.every(isTextOnly) : typeof children !== 'object' || children === null;
}
