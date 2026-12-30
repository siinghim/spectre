#!/bin/bash
# Called by both the Ubuntu build and the opt-in, per-user bootstrap installer.
set -euo pipefail
source_dir=$(realpath "$1")
target=$2
[[ $(uname -sm) == 'Linux x86_64' ]] || { echo 'Linux amd64 required' >&2; exit 1; }
[[ ! -e "$target" ]] || { echo "Existing runtime at $target. Move it aside before retrying." >&2; exit 1; }
work=$(mktemp -d "$(dirname "$target")/.marx-install.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
runtime="$work/runtime"
mkdir "$runtime" "$work/pnpm"
download=(curl --fail --show-error --silent --location --retry 3 --proto '=https' --proto-redir '=https')

echo '正在下载并校验运行时。Downloading and verifying Node.js and pnpm…'
node_dist=node-v24.24.0-linux-x64
"${download[@]}" "https://nodejs.org/dist/v24.24.0/$node_dist.tar.xz" -o "$work/node.tar.xz"
"${download[@]}" 'https://registry.npmjs.org/pnpm/-/pnpm-11.25.0.tgz' -o "$work/pnpm.tgz"
(
    cd "$work"
    echo 'e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17  node.tar.xz' | sha256sum -c -
    echo '5cde925b4f075f725eb71fbae18a42ffe784524789f19b61c731cb8721ec28aaee160e01a8d5af4fedb2a42cdbf300efe23db356b0d4a17b4d63e11f8ab7c956  pnpm.tgz' | sha512sum -c -
    tar -xJf node.tar.xz "$node_dist/bin/node" "$node_dist/LICENSE"
    tar -xzf pnpm.tgz --strip-components=1 -C pnpm
)
cp "$work/$node_dist/bin/node" "$work/$node_dist/LICENSE" "$runtime/"
cp "$source_dir/package.json" "$source_dir/pnpm-lock.yaml" "$runtime/"
(
    cd "$runtime"
    export PATH="$runtime:$PATH"
    # Keep dependency links inside the movable runtime, even if the user has
    # configured a global pnpm virtual store or a parent workspace.
    printf 'nodeLinker: isolated\nenableGlobalVirtualStore: false\n' > pnpm-workspace.yaml
    "$runtime/node" "$work/pnpm/bin/pnpm.mjs" install --frozen-lockfile --prod --ignore-scripts --store-dir "$work/store"
    # MARX uses absolute entry points. Generated executable wrappers contain build paths.
    find node_modules -type d -name .bin -prune -exec rm -rf -- {} +
    rm -f node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json pnpm-workspace.yaml
    test -f node_modules/@deepseek-ai/dsh/lib/bin.js
    ./node -e "require('node:assert').strictEqual(require('./node_modules/@deepseek-ai/dsh/package.json').version, require('./package.json').dependencies['@deepseek-ai/dsh'])"
)
mv -T "$runtime" "$target"
