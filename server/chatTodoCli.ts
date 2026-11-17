/**
 * typecode-todo: the per-chat list, written out on boot like the memory CLI.
 * The agent calls it; the island beside the prompt bar reads the same file.
 */
import { installCli } from './cliInstall';

const SOURCE = `#!/bin/sh
# typecode-todo — the short list for this chat.
#
#   typecode-todo create "Name" "Description" open     add a todo
#   typecode-todo update "Name"                        flip it done/open
#   typecode-todo delete "Name"                        remove it
#   typecode-todo list                                what is on the list
#
# The chat comes from TYPECODE_CHAT, which the engine sets for every command it
# runs. One line per todo: 1<TAB>name<TAB>description.
set -eu

DIR="\${TYPECODE_TODOS_DIR:-$HOME/.config/ptype/chat-todos}"
CHAT="\${TYPECODE_CHAT:-default}"
FILE="$DIR/$(printf '%s' "$CHAT" | tr -c 'a-zA-Z0-9._-' '_').tsv"

clean() {
  printf '%s' "$1" | tr '\\t\\r\\n' '   ' | sed 's/  */ /g; s/^ //; s/ $//'
}

ensure() { [ -d "$DIR" ] || mkdir -p "$DIR"; [ -f "$FILE" ] || : > "$FILE"; }

cmd=\${1:-help}
[ $# -gt 0 ] && shift || true
ensure

case "$cmd" in
  create)
    name=$(clean "\${1:-}")
    desc=$(clean "\${2:-}")
    status="\${3:-open}"
    [ -n "$name" ] || { echo "create needs a name" >&2; exit 1; }
    done=0
    case "$(printf '%s' "$status" | tr 'A-Z' 'a-z')" in
      done|complete|completed|closed|1|true|yes) done=1 ;;
    esac
    tmp="$FILE.$$"
    awk -F'\\t' -v name="$name" -v desc="$desc" -v done="$done" '
      BEGIN { added = 0 }
      {
        lname = tolower($2)
        if (lname == tolower(name)) {
          if (!added) { print done "\\t" name "\\t" (desc == "" ? $3 : desc); added = 1 }
          next
        }
        print
      }
      END { if (!added) print done "\\t" name "\\t" desc }
    ' "$FILE" > "$tmp" && mv "$tmp" "$FILE"
    echo "todo added: $name"
    ;;

  update)
    name=$(clean "\${1:-}")
    [ -n "$name" ] || { echo "update needs a name" >&2; exit 1; }
    tmp="$FILE.$$"
    found=0
    awk -F'\\t' -v name="$name" '
      BEGIN { hit = 0 }
      {
        if (tolower($2) == tolower(name)) {
          hit = 1
          printf "%d\\t%s\\t%s\\n", ($1 == "1" ? 0 : 1), $2, $3
        } else print
      }
      END { exit(hit ? 0 : 3) }
    ' "$FILE" > "$tmp" || found=$?
    if [ "$found" = "3" ]; then
      rm -f "$tmp"
      echo "no todo named $name" >&2
      exit 1
    fi
    mv "$tmp" "$FILE"
    echo "todo flipped: $name"
    ;;

  delete)
    name=$(clean "\${1:-}")
    [ -n "$name" ] || { echo "delete needs a name" >&2; exit 1; }
    tmp="$FILE.$$"
    awk -F'\\t' -v name="$name" '
      { if (tolower($2) != tolower(name)) print; else hit = 1 }
      END { exit(hit ? 0 : 3) }
    ' "$FILE" > "$tmp" || hit=$?
    if [ "\${hit:-0}" = "3" ]; then
      rm -f "$tmp"
      echo "no todo named $name" >&2
      exit 1
    fi
    mv "$tmp" "$FILE"
    echo "todo removed: $name"
    ;;

  list)
    if [ ! -s "$FILE" ]; then
      echo "the list is empty"
      exit 0
    fi
    awk -F'\\t' '{
      printf "%s %s\\n", ($1 == "1" ? "[x]" : "[ ]"), $2
      if ($3 != "") printf "      %s\\n", $3
    }' "$FILE"
    ;;

  path) echo "$FILE" ;;
  help|-h|--help)
    cat <<'EOF'
typecode-todo — the short list for this chat.

  create "Name" "Description" [open|done]
  update "Name"        flip done / open
  delete "Name"        remove it
  list                 what is on the list
EOF
    ;;
  *) echo "unknown command: $cmd" >&2; exit 1 ;;
esac
`;

export function installTodoCli(): string {
  return installCli('typecode-todo', SOURCE);
}
