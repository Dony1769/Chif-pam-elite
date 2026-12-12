#!/usr/bin/env python3
"""Vérifie que chaque appel .rpc() CSFMMPH nomme des arguments existants.

PostgREST résout une fonction par le nom de ses arguments : une clé inconnue
fait échouer l'appel avec « Could not find the function … in the schema cache ».
Ce contrôle compare les clés des appels TypeScript aux signatures SQL des
migrations CSFMMPH.

    python3 scripts/csfmmph-check-rpc-signatures.py
"""
import glob
import re
import sys

FUNCTION_RE = re.compile(
    r'create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)\s*\((.*?)\)\s*\nreturns',
    re.S | re.I,
)
CALL_RE = re.compile(r"\.rpc\(\s*'(\w+)'\s*,\s*\{")
KEY_RE = re.compile(r'(\w+)\s*:')


def sql_signatures():
    signatures = {}
    for path in sorted(glob.glob('supabase/migrations/*csfmmph*.sql')):
        text = open(path, encoding='utf-8').read()
        for match in FUNCTION_RE.finditer(text):
            names = []
            for raw in match.group(2).split(','):
                param = re.match(r'\s*(?:in|out|inout)?\s*(\w+)\s', raw, re.I)
                if param:
                    names.append(param.group(1).lower())
            signatures.setdefault(match.group(1).lower(), []).append((path, names))
    return signatures


def top_level_keys(body):
    keys, depth, index = [], 0, 0
    while index < len(body):
        char = body[index]
        if char in '{[(':
            depth += 1
        elif char in '}])':
            depth -= 1
        elif depth == 0:
            match = KEY_RE.match(body, index)
            if match:
                before = body[:index].rstrip()
                if not before or before[-1] in '{,':
                    keys.append(match.group(1))
                    index = match.end()
                    continue
        index += 1
    return keys


def call_sites():
    sources = glob.glob('src/app/csfmmph/**/*.ts*', recursive=True)
    sources += glob.glob('src/app/api/csfmmph/**/*.ts*', recursive=True)
    sources += glob.glob('src/server/csfmmph/**/*.ts*', recursive=True)
    for path in sources:
        text = open(path, encoding='utf-8').read()
        for match in CALL_RE.finditer(text):
            start, depth = match.end() - 1, 0
            for index in range(start, len(text)):
                if text[index] == '{':
                    depth += 1
                elif text[index] == '}':
                    depth -= 1
                    if depth == 0:
                        body = text[start + 1:index]
                        break
            else:
                continue
            yield path, text[:match.start()].count('\n') + 1, match.group(1), top_level_keys(body)


def main():
    signatures = sql_signatures()
    problems = 0
    calls = 0
    for path, line, name, keys in call_sites():
        calls += 1
        definitions = signatures.get(name.lower())
        if not definitions:
            print(f'{path}:{line} {name} : aucune définition SQL')
            problems += 1
            continue
        wanted = {key.lower() for key in keys}
        if not any(wanted <= set(params) for _, params in definitions):
            _, params = definitions[-1]
            print(f'{path}:{line} {name} : arguments {sorted(keys)} absents de {params}')
            problems += 1

    if problems:
        print(f'{problems} appel(s) incompatible(s) sur {calls}.')
        return 1
    print(f'{calls} appel(s) RPC conformes aux signatures SQL.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
