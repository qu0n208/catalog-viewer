# catalog-viewer

メタデータ定義に基づいて蓄積情報を公開・表示する、再利用可能な情報表示Webアプリケーションです。

based on muse_frontend_template v0.6.0

## ドキュメント

- [要件定義書](docs/requirements.md)
- [アーキテクチャ設計](docs/design/architecture.md)
- [データモデル定義](docs/design/data-model.md)
- [非機能・運用設計](docs/design/operations.md)
- [API](api/README.md)（層規約・環境変数・OpenAPI正本の生成）
- [参照構成スモーク確認手順](docs/reference-smoke.md)
- [参照デプロイ手順](docs/reference-deployment.md)（実デプロイ実証は未実施）
- [バックアップ取得・復旧確認手順](docs/backup-restore-check.md)
- [ワイン産地サンプル](samples/wine-regions/README.md)（定義＋産地レコード、投入・表示確認手順）

要件・設計文書の正本は本リポジトリ側です。ローカル側に複製がある場合は
本リポジトリの内容を正とし、二重管理しません。

設計の要点: 可搬性契約（コンテナ／PostgreSQL互換DB／
S3互換ストレージ／OIDC／環境変数）＋Docker Compose参照構成、
APIはTypeScript + Hono、閲覧側SSR・管理画面SPA、API契約は
リポジトリ内OpenAPIが正本、動的項目はJSONB列＋索引。詳細は
アーキテクチャ設計を参照してください。

## セットアップ

まず、どちらの作業をするかで必要な環境が違います。

| 作業 | 実行場所 | 必要なもの |
|---|---|---|
| フロントエンド開発・テスト | 開発コンテナー内、またはホスト／WSL | Node.js 26.15.1（`.nvmrc`）と npm 11.10 以上 |
| API・DB・ストレージを含む参照構成の起動 | **ホスト／WSL側のターミナル** | Docker Compose（WSL内Docker、またはDocker DesktopのWSL2連携） |
| `git push` | ホスト／WSL側のターミナル | Node.js（pre-pushのsecretlint実行用） |

開発コンテナー内には、意図的に `docker` も `curl` も入れていません
（ワークスペースのみをマウントする最小権限の設計です）。
そのため `docker compose` やヘルスチェックの `curl` は、
開発コンテナーのターミナルではなく、ホスト／WSL側で実行してください。
コンテナー内で `docker: command not found` になるのは故障ではありません。

Node.js 26.15.1（`.nvmrc`）と npm 11.10 以上が必要です。セキュリティ修正済みの
バージョン以外では `engine-strict` によりインストールが失敗します。

```bash
npm ci --ignore-scripts
git config core.hooksPath .githooks
npm run dev
```

`git config core.hooksPath .githooks` はクローン後に1回だけ必要です。
これによりpush前にsecretlintが秘密情報をスキャンします（pre-pushフック）。
secretlintが見つからない場合はpush自体を中止します（fail-closed）。
フックはpushを実行する側の環境で動くため、開発をコンテナーで行う場合でも、
pushする側（ホストやWSL）にNode.js（`.nvmrc` のバージョン）が必要です。
検出値は既定でマスクされます。`--no-maskSecrets` や、検出時でも終了コード0になる
`--output` は使わないでください。誤検知の場合はルール全体を無効化せず、
`.secretlintignore` や `allows` に理由付きで個別に許可してください。
なお、CI用のダミーであっても、パスワードを含むPostgreSQL接続文字列を
ファイルに直書きするとsecretlintが検知してpushを止めます。
接続文字列は直書きせず、
ユーザー・パスワード・DB名を個別の環境変数に分けて実行時に組み立ててください
（`.github/workflows/ci.yml` の実DBテストがその形です）。

`npm install` ではなく `npm ci` を使うことで、ロックファイルどおりの
バージョンだけが入ります。依存パッケージのインストールスクリプトは
`.npmrc` で無効化されており、公開から7日未満のバージョンも拒否されます
（サプライチェーン攻撃対策）。スクリプトが本当に必要なパッケージは、
内容を確認したうえで `npm rebuild <package> --ignore-scripts=false` を
個別に実行してください。

## スクリプト

- `npm run dev` — 開発サーバー起動（127.0.0.1:5173 のみ）
- `npm run build` — 型チェック＋本番ビルド
- `npm run lint` — Lint（oxlint）
- `npm run preview` — ビルド結果のプレビュー（127.0.0.1:4173 のみ）
- `npm test` — テスト実行（Vitest）。開発中は `npm run test:watch`
- `npm run test:coverage` — カバレッジ付きテスト実行（閾値は当面50%）
- `npm run secretlint` — 秘密情報スキャン（pre-pushとCIでも実行）
- `npm run check:i18n` — ロケールカタログのキー欠落チェック（CIではテストでも検証）
- `npm run check:operational-docs` — PRテンプレート、手順書構成、環境境界表、通常更新点検、固定ポート割当てのチェック（CIではテストでも検証）
- `npm run test:e2e` — E2Eテスト（Playwright、本番ビルドをプレビュー配信して検証）
- `npm run test:e2e:real` — serve-web＋実API＋実PostgreSQLのE2E（要 `DATABASE_URL`、DB名に test を含むテスト用DBのみ。CIではPRごとに実行）
- `npm run build:api` — API（`api/`）を `dist-api/` へコンパイル
- `npm run generate:openapi` — OpenAPI正本（`docs/api/openapi.json`）を再生成
- `npm run start:api` — コンパイル済みAPIを起動

テストは Testing Library + user-event でユーザー操作に近い形で書き、`src/test/setup.ts` で jest-dom マッチャーと自動クリーンアップを有効化しています。

E2Eテストは `e2e/` に Playwright で書きます（Chromiumのみ）。対象は本番ビルドのプレビュー配信（127.0.0.1:4173）で、APIはテスト内で `page.route()` によりスタブします。`ignore-scripts` のためブラウザは自動ダウンロードされません。初回のみ次を実行してください。

```bash
npm run test:e2e:install   # Chromium のダウンロード
npm run test:e2e
```

アクセシビリティは `e2e/accessibility.spec.ts` で axe（`@axe-core/playwright`）により WCAG 2.2 AA タグで検査します。各対象パスでは主要コンテンツ（見出し等）の描画を待ってから axe を実行し、serious／critical の違反で失敗します。minor／moderate の違反は失敗させず、棚卸し対象として `[a11y] <path> <impact> <ruleId>: <help>（対象N件）` 形式でテストログへ出力し、JSON添付とアノテーションにも残します。検査対象は `/`・`/about`・`/records/record-1`（詳細）・`/login`・404・英語ロケール代表の `/en`・`/en/about` です。`/admin/*` は要認証で未ログインでは到達できず（遷移先の `/login` が対象）、`/en` 配下の残りは同一コンポーネント共有のため代表画面で足りる判断で対象外にしています。画面を追加したら検査対象パスにも追加してください（対象外にする場合は理由を明記してください）。

開発コンテナー内ではブラウザのOSライブラリが不足する場合があります。その場合はホスト側で実行するか、コンテナーに必要なライブラリを追加してください。CIでは `e2e` ジョブが `--with-deps` 付きでインストールし、失敗時にレポートとトレースをアーティファクトへ保存します。

## ローカル参照構成（Docker Compose）

フロント（web）／API（api）／PostgreSQL（db）／S3互換ストレージ（storage）を
まとめて起動できます。PostgreSQLやストレージをローカルへ別途インストールする
必要はありません。`compose.yaml` が公式イメージを引いてコンテナーとして
起動します。必要なのはDocker Composeだけです。

### 実行場所

開発コンテナーの中ではなく、**ホスト／WSL側のターミナル**で、
リポジトリのルートから実行してください。開発コンテナー内には
`docker` も `curl` もありません。DockerはWSL内にインストールしたもの、
またはDocker DesktopのWSL2連携のどちらでも構いません（Docker Desktopは
必須ではありません）。WSLで `docker: command not found` になる場合は、
WSL内Dockerのインストール状態、またはDocker Desktop利用時はWSL
integrationがそのディストリビューションで有効かを確認してください。

ポートの割り当ては、開発サーバー（devcontainer内 `npm run dev`）が5173、
Compose画面が4173、APIが3000です。VS Codeのdevcontainer接続ウィンドウの
ポート転送5173はdevcontainer内の開発サーバー向けであり、Compose画面では
ありません。Compose画面はWindowsブラウザで `http://127.0.0.1:4173/` を
開きます。開けない場合は、WSL側で `curl http://127.0.0.1:4173/` と
`docker compose ps` のPORTS表示を確認し、次にWSLのネットワーク方式と
VS Codeのポート転送の占有を確認してください。`address already in use` や
web起動中なのにPORTSが空の場合は、同じポートを転送・占有している
VS Codeウィンドウ側の転送を止めてから `docker compose up -d` し直します。

### 手順

1. `.env` を用意します。`.env` はコミットしません。

   ```bash
   cp .env.example .env
   ```

   `.env` で次を設定してください。未設定のまま起動すると
   `required variable POSTGRES_PASSWORD ... set POSTGRES_PASSWORD in .env`
   のようなエラーで、コンテナー起動前に止まります。

   | 変数 | 設定内容 |
   |---|---|
   | `POSTGRES_PASSWORD` | 必須。dbコンテナーの初期パスワード。ローカル確認用に任意の文字列でよい |
   | `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | 必須。ローカル確認用に任意の文字列でよい |
   | `DEV_ADMIN_ENABLED` | 管理画面で定義保存・レコード作成を試す場合は `true`。画面側の有効化もこの値から決まるため、`.env` で設定するのはこの変数だけです。変更後は `docker compose up --build` でwebイメージの再ビルドが必要です。本番・公開環境では必ず `false` |

2. 起動します。初回はイメージ取得とビルドに時間がかかります。
   ログに `api listening` と `web listening` が出て、db・storage・apiが
   Healthyになれば起動完了です（このターミナルはログ表示のままにします）。

   ```bash
   docker compose up --build
   ```

3. 別ターミナル（ホスト／WSL側）でヘルスチェックを確認します。
   次のように `status` と各チェックが `ok` になれば成功です。

   ```bash
   curl http://127.0.0.1:3000/health
   # {"status":"ok","checks":{"database":"ok","storage":"ok"}}
   ```

   `Failed to connect` の場合は、まだ起動途中か、2のターミナルで
   エラーが出ていないかを確認してください。

4. ブラウザで動作を確認します。

   - `http://127.0.0.1:4173/admin/definition` で親タイプに必須の
     文字列項目を1つ作って定義を保存する
   - `http://127.0.0.1:4173/admin/records` でレコードを作成して公開する
   - `http://127.0.0.1:4173/` に公開レコードが表示され、詳細へ遷移できる

   詳細な確認項目と記録欄は
   [参照構成スモーク確認手順](docs/reference-smoke.md) を参照してください。

5. 終了します（2のターミナルで Ctrl+C の後、または別ターミナルで実行）。

   ```bash
   docker compose down
   ```

   DB・ストレージのデータも消す場合だけ `docker compose down -v` を
   使ってください。ボリュームごと削除され、保存した定義・レコードは戻りません。

フロントは `http://127.0.0.1:4173`、APIは `http://127.0.0.1:3000`、
S3互換ストレージは `http://127.0.0.1:8333` で待ち受けます。
公開ポートはいずれもループバックのみです。環境変数の詳細は
[API](api/README.md) を参照してください。

## ディレクトリ構成

```
api/          API（routes／services／DBアクセスの層規約は api/README.md）
src/
  components/  再利用可能なUIコンポーネント（ui/ は基本部品）
  features/    機能単位のスキーマ・APIフック・認証等
  pages/       画面単位のコンポーネント
  hooks/       カスタムフック
  i18n/        国際化（ロケール判定・カタログ locales/<locale>/common.json）
  lib/         ユーティリティ・APIクライアント等
  mocks/       MSWモック（テスト用）
  assets/      画像等の静的アセット
  styles/      共通スタイル
  App.tsx      ルートコンポーネント
  main.tsx     エントリーポイント
```

## ルーティング

React Router を使います。ルート定義は `src/router.tsx`、共通レイアウト（ヘッダー・フッター・ダークモード切替）は `src/components/layout.tsx`、画面は `src/pages/` に置きます。

ページを足す手順は次のとおりです。

1. `src/pages/` に画面コンポーネントを作る（default export）
2. `src/router.tsx` に `lazy()` で読み込むルートを追加する（ルート単位でコード分割されます）
3. 必要なら `src/components/layout.tsx` のナビゲーションに追加する

未知のパスは `src/pages/not-found.tsx`（404）を表示します。ルートツリーは既定ロケール（ja、プレフィックスなし）と `/en` 配下の両方にマウントされます（「国際化（i18n）」参照）。内部リンクは `localizedPath()` で現在のロケールプレフィックスを保持してください。

## データ取得

- サーバー状態は TanStack Query（`src/lib/query-client.ts`、`QueryClientProvider` は `src/App.tsx`）で管理します
- API呼び出しは `src/lib/api.ts` の `apiFetch(path, schema)` を使い、レスポンスを Zod スキーマで検証します。接続先は環境変数 `VITE_API_BASE_URL`（既定 `/api`）で切り替えます
- 機能ごとのスキーマとクエリフックは `src/features/<feature>/` に置きます（例: `src/features/records/`、`src/features/definition/`）
- ローディング／エラー／空状態の表示は `src/components/query-state.tsx` の `QueryState` で統一します
- テストでは MSW（`src/mocks/handlers.ts`、`src/mocks/server.ts`）でAPIをモックします。テストごとの差し替えは `server.use(...)` で行います

## 一覧（検索・絞り込み・並び替え・ページング）

- 閲覧側一覧（`/`）は表示定義で選択した形式（カード／表／地図／ミニグラフ／数値バー／ツリー）で描画し、検索・絞り込み（AND）・並び替え（空値最後）・ページング（既定20件／上限100件）はサーバー側で行います
- 管理側一覧（`/admin/records`）もページング（既定20件／上限100件）で、公開状態で絞り込めます

## フォーム

- フォームは React Hook Form + Zod（`@hookform/resolvers` の `zodResolver`）で検証します。入力スキーマは機能フォルダの `schema.ts` に置き、APIレスポンスのスキーマと分けて定義します
- ラベル・入力・検証エラーメッセージは `src/components/form-field.tsx` の `FormField` で組み立て、`aria-invalid` / `aria-describedby` を付けます
- 送信は TanStack Query の mutation で行い、成功時に一覧クエリを無効化します。送信中はボタンを無効化し、失敗時はエラーメッセージを表示します
- 例: `src/features/records/record-form.tsx`（メタデータ定義から動的生成）

## 画面追加の手順

新しい画面はこの手順で追加します。

1. `src/features/<feature>/` にスキーマ／APIフックを書く
2. `src/pages/` にページコンポーネントを作り、`QueryState` でローディング／エラー／空状態を表示する
3. `src/router.tsx` に lazy ルートを追加し、必要なら `src/components/layout.tsx` のナビゲーションに追加する
4. `src/mocks/handlers.ts` にモックAPIを追加し、テストを書く

## 認証

- ログインは汎用OIDC（環境変数で任意のIdPを指定）で、招待・ロール
  （管理者／編集者）・無効化はアプリ側で管理します。未招待アカウントは
  管理画面に入れません。初回管理者は `INITIAL_ADMIN_EMAIL` です
- 認証状態は `GET /api/auth/me` から取得し、保護ルートは `RequireAuth` で
  囲みます。認可はAPI側で操作ごとに強制します
- ローカル確認用の開発用管理者（`DEV_ADMIN_ENABLED` /
  `VITE_DEV_ADMIN_ENABLED`）は本番以外でのみ有効です

## グラフ表示

- 棒グラフは依存なしの自前SVG部品 `src/components/bar-chart.tsx`（`BarChart`）を使います。テンプレート段階ではバンドル・保守コストを避け、アクセシビリティを自前で担保する判断です
- 同じデータを表形式（視覚的には非表示）でも描画し、スクリーンリーダーで正確な値が読めます
- インタラクティブなグラフや複数系列が必要になった時点で、グラフライブラリ（Recharts等）の導入を再検討します
- 詳細画面のグラフは `src/components/record-chart.tsx`（レーダー／棒／円、表代替付き）です

## 共通基盤

- **ErrorBoundary**: `src/components/error-boundary.tsx`。描画時例外のフォールバック表示。エラートラッキング導入時はここで送信します
- **環境変数**: `src/lib/env.ts` で Zod 検証します。`.env.example` を `.env.local` にコピーして使います。`VITE_` 変数は公開されるため秘密情報を入れないでください
- **トースト**: `src/components/toast.tsx` の `useToast().toast(message)` で通知します。高度な挙動が必要になったらライブラリ（sonner等）へ置き換えます
- **フォーマット**: 日付・数値・通貨・相対時刻は `src/lib/format.ts` に集約します。ロケール引数（既定 `ja`、ja→ja-JP / en→en-US）を取り、Intlフォーマッタはロケールごとにキャッシュします
- **テーブル**: 基本部品は `src/components/ui/table.tsx`。ソート・選択等のロジックはアプリ側で追加します

## 国際化（i18n）

react-i18next / i18next で日本語（既定）と英語に対応しています。ドキュメントは日本語です。

- **URLロケール**: jaはプレフィックスなし（`/about`）、enは `/en` プレフィックス（`/en/about`）。URLがロケールの正本で、ヘッダーの言語切替は同じページのままプレフィックスを切り替えます。保存された言語設定（localStorage）はルート `/` でのみリダイレクトに使われ、ディープリンクのロケールは書き換えません
- **カタログ**: UI文言は `src/i18n/locales/{ja,en}/common.json` に集約し、コンポーネントでは `useTranslation()` の `t()` で参照します。カタログはロケールごとに動的importで遅延読み込みされるため、初期バンドルには表示中のロケール分だけが含まれます。Zodの検証メッセージはカタログキーを保持し、フォーム側で翻訳します
- **html lang/dir**: `index.html` の初期値は `lang="ja"` で、表示中ロケールに合わせて `<html lang>` と `dir` を同期します（現行ロケールはいずれもLTR。RTL言語の追加時はレイアウトの実証が別途必要です）
- **欠落チェック**: `npm run check:i18n`（`scripts/check-i18n.mjs`）がカタログ間のキー差分で失敗します。同じ検証を `src/i18n/catalogs.test.ts` でも行うため、既存CIのテストジョブでも欠落が検出されます。複数形サフィックス（`_one` / `_other` 等）は言語ごとに必要な形が違うため正規化して比較します
- **対象範囲**: 翻訳対象はUI文言のみです。ユーザーデータ（レコードの値等）やAPIレスポンスの文言は翻訳しません。翻訳サービス連携も含みません。なお、これはテンプレートから継承したUI多言語基盤であり、登録コンテンツ自体の多言語対応は要件の未決#15として別途判断します
- **SEO/SSR**: 閲覧側（一覧 `/`、詳細 `/records/{id}`、enは `/en` プレフィックス）はReact SSRで、本文・title・descriptionを含むHTMLを返します。下書き・非公開・削除済みの詳細は404です。canonical・OGP（画像なし時は画像メタなし）・`/sitemap.xml`・`/robots.txt` を含み、検索流入オフ（サイト単位）ではnoindex＋空sitemap＋全面Disallowになります。絶対URLの起点は `PUBLIC_ORIGIN`（未設定時はHostから導出）です。詳細のグラフ形式（レーダー／棒／円／なし）は表示定義で選択し、表を代替表示として併記します

ロケールを追加する手順は次のとおりです。

1. `src/i18n/locales/<locale>/common.json` を既存カタログと同じキーで作成する
2. `src/i18n/locale.ts` の `Locale` 型・`SUPPORTED_LOCALES`・プレフィックス判定（`localeFromPathname` / `stripLocalePrefix`）にロケールを追加する
3. `src/i18n/i18n.ts` のカタログローダーと `supportedLngs`、`src/components/layout.tsx` の言語名ラベル、`src/lib/format.ts` のIntlロケール・既定通貨、`scripts/check-i18n.mjs` の対象ロケールに追加する
4. `src/router.tsx` に `/<locale>` 配下のルートツリーを追加し、`npm run check:i18n` とテストでキー欠落がないことを確認する

## デザイン

Tailwind CSS v4（`@tailwindcss/vite`）＋ shadcn/ui 型の構成です。

- デザイントークンは `src/index.css` のCSS変数（OKLCH）で定義し、`@theme inline` でTailwindに接続します。テーマ変更はここだけを直します
- 基本UI部品は依存ライブラリではなく `src/components/ui/` にソースとして所有します（Button / Input / Card / Label / Table）。部品を増やすときは shadcn/ui の部品を取り込むか、同じ形式で追加します。設定は `components.json`
- ダークモードは `html` 要素への `.dark` クラス付与で切り替えます。選択は `localStorage` に保存し、未保存時はOS設定（`prefers-color-scheme`）に追随します
- アイコンは lucide-react、importエイリアスは `@/`（`src/`）です
- クラス名の結合は `@/lib/utils` の `cn()` を使います

## 開発コンテナー

VS Code の Dev Containers 拡張で「Reopen in Container」を選ぶと、`.devcontainer/` の定義でコンテナーが起動します。

- ベースイメージは Node.js 26.15.1 をダイジェスト固定し、ビルド時に Debian のセキュリティ更新を適用します
- マウントされるのはこの作業ディレクトリのみです。DockerソケットやSSH鍵、クラウド認証情報はマウントしないでください（コンテナー内のコードから読めてしまいます）
- コンテナー内は非rootユーザー（node）で、Linux capability は全て削除され、権限昇格も禁止されています
- 依存関係は `npm ci --ignore-scripts` でロックファイルどおりにインストールされます
- 開発サーバーのポート5173が転送されます
- コンテナー内に `docker` と `curl` はありません。Docker Compose参照構成の
  起動とヘルスチェック、`git push` はホスト／WSL側で行ってください
  （「セットアップ」「ローカル参照構成」参照）

## セキュリティ

### 開発・プレビューサーバー

`vite.config.ts` で次を有効化しています。

- 127.0.0.1 のみにバインド（`--host` や `host: true` で公開しないこと。公開された開発サーバーはファイル読み取り・RCEの攻撃対象になってきました）
- `allowedHosts` による Host ヘッダー制限（DNSリバインディング対策）、CORS無効
- `server.fs.strict` と `.env`・鍵・`.git` 等の配信拒否リスト
- CSP、`X-Content-Type-Options`、`Referrer-Policy`、`Permissions-Policy`、フレーム埋め込み禁止などのヘッダー
- 本番ビルドではソースマップを出力しません

外部APIやフォント等を追加する場合は、CSPにオリジンを明示的に追加してください。`*` は使わないでください。

開発サーバー公開の禁止と、外部リポジトリを開く前のエージェント／IDE設定の確認については、[SECURITY.md](SECURITY.md) の「開発環境の注意」を参照してください。

### 本番配信時の必須ヘッダー

静的ホスティング側で、少なくとも次を付与してください（プレビューサーバーの
CSPがそのまま使えます）。ヘッダーを設定できないホスティングでは、
CDNやリバースプロキシを前段に置いてください。

```
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
Strict-Transport-Security: max-age=31536000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
```

HSTSは本番のHTTPS配信でのみ付与してください。`VITE_` プレフィックスの
環境変数はクライアントに埋め込まれて公開されるため、秘密情報を入れないでください。

### 依存関係とCI

- Dependabot が npm・Docker（開発コンテナー）・GitHub Actions を毎週確認します。通常更新には7日（Dockerは3日）のクールダウンがあり、セキュリティ更新は遅延しません
- CI（`.github/workflows/ci.yml`）で `npm audit --audit-level=high`、Lint、テスト、ビルドを実行し、PRでは依存関係レビューを行います。週次実行で、変更がなくても新規脆弱性を検出します
- CodeQL（`.github/workflows/codeql.yml`）で静的解析を行います
- Security Scan（`.github/workflows/security-scan.yml`）で、OSV-Scanner による依存パッケージの第二診断と、Trivy による開発コンテナーイメージの脆弱性スキャンを週次実行し、結果を Security タブへ SARIF で上げます。通知と月次棚卸しの手順は [SECURITY.md](SECURITY.md) の「脆弱性診断の定期確認」を参照してください
- GitHub Actions はコミットSHAで固定し、トークン権限は最小化しています。キャッシュは使っていません

### リポジトリ設定（手動確認）

コードでは設定できないため、GitHub側で次を有効化してください。

- Settings → Code security: Dependabot alerts / security updates、Secret scanning と Push protection、Private vulnerability reporting
- Settings → Actions → General: Workflow permissions は Read and write permissions にする（read-only にすると、CodeQL の `security-events: write` と依存関係レビューの `pull-requests: write` が許可されず、ワークフローが起動失敗します。各ワークフロー側で `permissions` を明示して最小権限に絞っています）
- Settings → Rules → Rulesets: `main` と `develop` にブランチ保護（PR必須、必須ステータスチェック `build` / `analyze` / `dependency-review` / `e2e`、force push禁止、削除禁止）

## ブランチ運用

`main` ← `develop` ← `feature/xxx` の流れで開発します。`main` と
`develop` への直接プッシュは禁止し、変更はPR経由で取り込みます。
詳細は [CONTRIBUTING.md](CONTRIBUTING.md) を参照してください。

## ライセンス

[MIT License](LICENSE) です。create-vite テンプレート由来のファイル、
依存関係、React/Vite の名称・ロゴに関する注意書きも LICENSE に記載しています。
