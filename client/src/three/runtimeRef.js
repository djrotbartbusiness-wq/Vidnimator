// Shared access to the live preview runtime so the exporter can render the
// exact same Three.js scene off-screen without duplicating any logic.
let runtime = null;

export function setRuntime(next) {
  runtime = next;
}

export function getRuntime() {
  return runtime;
}
