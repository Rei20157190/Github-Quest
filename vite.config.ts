import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/**
 * GitHub Pages デプロイ用の base パスを解決する。
 * - 環境変数 VITE_BASE_PATH が指定されていればそれを優先する
 * - GitHub Actions 上ではリポジトリ名から `/<repo>/` を自動算出する
 * - ローカル本番ビルド時は `/Github-Quest/`、開発サーバー時は `/` を使用する
 */
function resolveBasePath(command: 'build' | 'serve'): string {
  if (process.env.VITE_BASE_PATH) {
    return process.env.VITE_BASE_PATH;
  }
  if (process.env.GITHUB_REPOSITORY) {
    const repoName = process.env.GITHUB_REPOSITORY.split('/')[1];
    if (repoName) {
      return `/${repoName}/`;
    }
  }
  return command === 'build' ? '/Github-Quest/' : '/';
}

export default defineConfig(({ command }) => ({
  base: resolveBasePath(command),
  plugins: [react(), tailwindcss()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vendor-react', test: /node_modules\/(react|react-dom)\// },
            { name: 'vendor-icons', test: /node_modules\/lucide-react\// },
            { name: 'game-worlds', test: /src\/game\/worlds\// },
          ],
        },
      },
    },
  },
}));
