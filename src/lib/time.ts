/** Hora actual. Solo llamar en código que ya corre por request (después de cookies()/io()). */
export function nowMs() {
  return Date.now();
}
