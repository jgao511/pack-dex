// Generate the database check from the same patterns used by both clients.
// Freeze each deployed migration. Generate a new one for future policy changes.
import { blocked, substitutions } from "../mobile-app/src/trade/displayName.js";
const normalized = "normalize(display_name, NFKC)";
const compact = "regexp_replace(lower(normalize(display_name, NFKD)), '[\\u0300-\\u036f _-]', '', 'g')";
export const predicate = `display_name is null or (
    char_length(display_name) between 2 and 20
    and display_name = btrim(display_name)
    and ${normalized} ~ '^[[:alnum:] _-]+$'
    and ${normalized} ~ '[[:alpha:]]'
    and char_length(regexp_replace(${normalized}, '[^[:digit:]]', '', 'g')) < 7
    and translate(${compact}, '${substitutions[0]}', '${substitutions[1]}') !~ '${blocked}'
    and regexp_replace(${compact}, '[0-9]+$', '') !~ '${blocked}'
  )`;
export const migration = `set local lock_timeout = '3s';
alter table public.trade_profiles
  add constraint trade_display_name_policy check (${predicate});
`;
