/**
 * The typecode-memory CLI. The engine writes it out on boot so the agent has
 * one file to read from and append to, in every project, without a PATH setup
 * and without a dependency.
 */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { installCli } from './cliInstall';

const HEADER = `# Typecode memory

One line per thing worth remembering: decisions, not transcripts.
\`typecode-memory log "..."\` adds one, newest first.

## Log
`;

const SOURCE = `#!/bin/sh
# typecode-memory — one file, one line per thing worth remembering.
#
#   typecode-memory log "what happened"     add an entry (date stamped)
#   typecode-memory list [n]                newest first, numbered
#   typecode-memory search <term>           find entries
#   typecode-memory show <n|term>           print one entry in full
#   typecode-memory path                    print the file it uses
#   typecode-memory edit                    open it in $EDITOR
#
# The file is TYPECODE_MEMORY if set, else ~/.config/ptype/typecode-memory.md.
set -eu

MEM="\${TYPECODE_MEMORY:-$HOME/.config/ptype/typecode-memory.md}"
HEADER='# Typecode memory

One line per thing worth remembering: decisions, not transcripts.
\`typecode-memory log "..."\` adds one, newest first.

## Log
'

ensure() {
  dir=$(dirname "$MEM")
  [ -d "$dir" ] || mkdir -p "$dir"
  if [ ! -f "$MEM" ]; then
    printf '%s\\n' "$HEADER" > "$MEM"
  fi
}

usage() {
  cat <<'EOF'
typecode-memory — what is worth remembering, in one file.

  log "text"        add an entry, dated today, newest first
  list [n]          the newest n entries (default 20), numbered
  search <term>     entries containing term (case-insensitive)
  show <n|term>     print entry n from \`list\`, or the first match
  path              the file being used
  edit              open the file in $EDITOR
EOF
}

cmd=\${1:-help}
[ $# -gt 0 ] && shift || true
ensure

case "$cmd" in
  log)
    text="$*"
    [ -n "$text" ] || { echo "nothing to log" >&2; exit 1; }
    # One entry is one line.
    text=$(printf '%s' "$text" | tr '\\n' ' ' | sed 's/  */ /g; s/^ //; s/ $//')
    date=$(date +%Y-%m-%d)
    tmp="$MEM.tmp.$$"
    # Insert right after the "## Log" heading so newest stays first.
    awk -v entry="- **$date** — $text" '
      { print }
      /^## Log$/ && !done { getline blank; print blank; print entry; done = 1 }
    ' "$MEM" > "$tmp" && mv "$tmp" "$MEM"
    echo "logged: $text"
    ;;

  list)
    n=\${1:-20}
    grep -n '^- ' "$MEM" | head -n "$n" | awk -F: '{
      line = $0
      sub(/^[0-9]+:/, "", line)
      sub(/^- \\*\\*[0-9-]+\\*\\* — /, "", line)
      printf "%2d  %s\\n", ++i, line
    }'
    ;;

  search)
    term="$*"
    [ -n "$term" ] || { echo "search what?" >&2; exit 1; }
    hits=$(grep '^- ' "$MEM" | grep -i -- "$term" | sed 's/^- //; s/\\*\\*\\([0-9-]*\\)\\*\\* — /\\1 — /' || true)
    [ -n "$hits" ] && printf '%s\\n' "$hits" || echo "nothing matches $term"
    ;;

  show)
    want="$*"
    [ -n "$want" ] || { echo "show what? (a number from list, or a term)" >&2; exit 1; }
    case "$want" in
      *[!0-9]*)
        grep '^- ' "$MEM" | grep -i -- "$want" | head -n 1 | sed 's/^- //; s/\\*\\*\\([0-9-]*\\)\\*\\* — /\\1 — /'
        ;;
      *)
        grep '^- ' "$MEM" | sed -n "\${want}p" | sed 's/^- //; s/\\*\\*\\([0-9-]*\\)\\*\\* — /\\1 — /'
        ;;
    esac
    ;;

  path) echo "$MEM" ;;
  edit) "\${EDITOR:-vi}" "$MEM" ;;
  help|-h|--help) usage ;;
  *) usage; exit 1 ;;
esac
`;

export function memoryPaths(): { dir: string; bin: string; file: string } {
  const dir = join(homedir(), '.config', 'ptype', 'bin');
  return {
    dir,
    bin: join(dir, 'typecode-memory'),
    file: process.env.TYPECODE_MEMORY?.trim() || join(homedir(), '.config', 'ptype', 'typecode-memory.md'),
  };
}

/** Write the CLI and make sure the memory file exists. Safe to call on every boot. */
export function installMemoryCli(): { bin: string; file: string } {
  const { file } = memoryPaths();
  const bin = installCli('typecode-memory', SOURCE);
  try {
    if (!existsSync(file)) {
      mkdirSync(join(file, '..'), { recursive: true });
      writeFileSync(file, HEADER, 'utf8');
    }
  } catch {
    /* a missing memory file is not fatal */
  }
  return { bin, file };
}
