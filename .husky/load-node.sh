#!/usr/bin/env sh
# GUI 客户端（VS Code、Sourcetree 等）调 git 时不会加载 shell profile，nvm 的 node
# 不在 PATH 里，钩子会直接报 "npm: command not found"。这里把 node 环境补回来。
if ! command -v npm >/dev/null 2>&1; then
  export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
  if [ -s "$NVM_DIR/nvm.sh" ]; then
    . "$NVM_DIR/nvm.sh" >/dev/null 2>&1 || true
  else
    PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
    export PATH
  fi
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "husky: 找不到 npm，无法执行提交校验。请在有 node 环境的终端重试，或临时用 HUSKY=0 跳过。" >&2
  exit 1
fi
