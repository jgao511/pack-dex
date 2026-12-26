set local lock_timeout = '3s';
alter table public.trade_profiles
  add constraint trade_display_name_policy check (display_name is null or (
    char_length(display_name) between 2 and 20
    and display_name = btrim(display_name)
    and normalize(display_name, NFKC) ~ '^[[:alnum:] _-]+$'
    and normalize(display_name, NFKC) ~ '[[:alpha:]]'
    and char_length(regexp_replace(normalize(display_name, NFKC), '[^[:digit:]]', '', 'g')) < 7
    and translate(regexp_replace(lower(normalize(display_name, NFKD)), '[\u0300-\u036f _-]', '', 'g'), '01345789аесорхуіјѕкмтαεορχικτ', 'oieastbgaecopxyijskmtaeopxikt') !~ 'f+u+c+k+|^f+u+k+$|s+h+i+t+|b+i+t+c+h+|^c+u+n+t+|c+u+n+t+$|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+|w+h+o+r+e+|s+l+u+t+|n+i+g+g+[ae]+r*|f+a+g+g+o+t+|r+e+t+a+r+d+|^f+a+g+$|n+a+z+i+|h+i+t+l+e+r+|killyourself|^kys$|killall|p+o+r+n+|hentai|sexting|onlyfans|^sex(y)?$|^xxx$|packdex(admin|staff|support|team|mod|official|help)|(admin|staff|support|team|mod|official|help)packdex|^(packdex|admin|administrator|moderator|official|support|staff|packdexsecurity)$|discord(gg|com)|snapchat|telegram|whatsapp|instagram|cashapp|venmo|paypal|https|^www|dotcom$|dotnet$|dotgg$|^dmme$|dmonly|sendnudes'
    and regexp_replace(regexp_replace(lower(normalize(display_name, NFKD)), '[\u0300-\u036f _-]', '', 'g'), '[0-9]+$', '') !~ 'f+u+c+k+|^f+u+k+$|s+h+i+t+|b+i+t+c+h+|^c+u+n+t+|c+u+n+t+$|a+s+s+h+o+l+e+|d+i+c+k+h+e+a+d+|w+h+o+r+e+|s+l+u+t+|n+i+g+g+[ae]+r*|f+a+g+g+o+t+|r+e+t+a+r+d+|^f+a+g+$|n+a+z+i+|h+i+t+l+e+r+|killyourself|^kys$|killall|p+o+r+n+|hentai|sexting|onlyfans|^sex(y)?$|^xxx$|packdex(admin|staff|support|team|mod|official|help)|(admin|staff|support|team|mod|official|help)packdex|^(packdex|admin|administrator|moderator|official|support|staff|packdexsecurity)$|discord(gg|com)|snapchat|telegram|whatsapp|instagram|cashapp|venmo|paypal|https|^www|dotcom$|dotnet$|dotgg$|^dmme$|dmonly|sendnudes'
  ));
