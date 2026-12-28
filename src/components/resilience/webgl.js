export function hasWebGL(
  doc = typeof document !== 'undefined' ? document : null,
) {
  try {
    if (!doc) return false;

    const canvas = doc.createElement('canvas');
    const context = canvas.getContext('webgl2');

    if (!context) return false;

    // Release the temporary capability-check context.
    context.getExtension('WEBGL_lose_context')?.loseContext();

    return true;
  } catch {
    return false;
  }
}
