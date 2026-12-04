/**
 * ZeroLogin (zerologin.in) — Database Layer
 * IndexedDB has been removed. All room and file persistence is handled by Supabase
 * via assets/js/supabase-client.js and supabase/schema.sql.
 */

export function isIndexedDBSupported() {
  return false;
}
