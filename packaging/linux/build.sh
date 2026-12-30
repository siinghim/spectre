#!/bin/bash
# Build on Ubuntu amd64 as a normal user. No global Node, pnpm or root install.
set -euo pipefail
umask 022
repo=$(realpath "$(dirname "$0")/../..")
cd "$repo"
out=$(realpath -m "${1:-dist}")
work=$(mktemp -d)
trap 'rm -rf -- "$work"' EXIT
[[ $(dpkg --print-architecture) == amd64 && $EUID -ne 0 ]] || {
    echo 'Use a non-root Ubuntu amd64 runner.' >&2
    exit 1
}
bash -n packaging/linux/marx
bash -n packaging/linux/setup-runtime.sh
bash packaging/linux/setup-runtime.sh "$repo" "$work/runtime"
version=$("$work/runtime/node" -p "require('./package.json').version")
name="MARX-$version-ubuntu-amd64"
pkg="$work/pkg"
"$work/runtime/node" packaging/linux/build.mjs --stage "$pkg"
"$work/runtime/node" packaging/linux/build.mjs --bootstrap "$work"
mv "$work/runtime" "$pkg/usr/lib/gongdu-marx/"
printf 'Installed-Size: %s\n' "$(du -sk "$pkg/usr" | cut -f1)" >> "$pkg/DEBIAN/control"
dpkg-deb --root-owner-group -Zgzip -z4 --build "$pkg" "$work/$name.deb"

# Inspect the actual output, using the same unprivileged launcher as the menu.
# Provision the bootstrap with the freshly verified runtime to avoid a second
# network download. Neither invocation touches the builder's DSH user profile.
export HOME="$work/test-home" XDG_DATA_HOME="$work/test-home/data"
unset MARX_CORPUS_DIR
mkdir -p "$XDG_DATA_HOME/marx"
for suffix in '' '-bootstrap'; do
    archive="$work/$name$suffix.deb"
    test "$(dpkg-deb -f "$archive" Package)" = gongdu-marx
    test "$(dpkg-deb -f "$archive" Architecture)" = amd64
    dest="$work/check$suffix"
    dpkg-deb -x "$archive" "$dest"
    app="$dest/usr/lib/gongdu-marx"
    if [[ $suffix == '-bootstrap' ]]; then
        key=$(cat "$app/setup-runtime.sh" "$app/pnpm-lock.yaml" | sha256sum)
        ln -s "$work/check/usr/lib/gongdu-marx/runtime" "$XDG_DATA_HOME/marx/runtime-${key:0:16}"
    fi
    if command -v desktop-file-validate >/dev/null; then
        desktop-file-validate "$dest/usr/share/applications/gongdu-marx.desktop"
    fi
    "$dest/usr/bin/marx" --corpus status > "$work/status"
    grep -Fq "$XDG_DATA_HOME/marx/.corpus" "$work/status"
    "$dest/usr/bin/marx" --dump-config > "$work/config"
    grep -q 'gongdu' "$work/config"
    test -d "$XDG_DATA_HOME/marx/.local-data"
    test ! -e "$app/.local-data"
    "$work/check/usr/lib/gongdu-marx/runtime/node" packaging/linux/smoke.mjs "$dest/usr/bin/marx"
    test ! -e "$app/.local-data"
done
mkdir -p "$out"
for file in "$work/$name.deb" "$work/$name-bootstrap.deb"; do
    [[ ! -e "$out/${file##*/}" ]] || { echo "Output already exists: ${file##*/}" >&2; exit 1; }
done
mv "$work/$name.deb" "$work/$name-bootstrap.deb" "$out/"
sha256sum "$out/$name.deb" "$out/$name-bootstrap.deb"
