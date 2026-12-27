# Security Policy（セキュリティポリシー）

> English summary: Only the latest release is supported; older versions
> receive no backports, and fixes ship in the next release. Please report
> vulnerabilities privately via GitHub Private Vulnerability Reporting
> (Security tab → Report a vulnerability), never in a public issue. This
> policy covers the catalog-viewer application and this repository.

本書は日本語を正とします。

## 対象範囲

本ポリシーは、catalog-viewer アプリケーションと本リポジトリを対象とします。

本リポジトリは基盤テンプレート（`muse_frontend_template`）から生成され、
テンプレート側の修正は同期PRで取り込みます。必須チェック、Dependabot、
Private Vulnerability Reporting などのリポジトリ設定は本リポジトリ側で
維持してください（[README の「リポジトリ設定（手動確認）」](README.md)
を参照）。

## サポート対象バージョン

- サポート対象は**最新リリースのみ**です。
- 旧バージョンへのバックポートは行いません。セキュリティ修正は
  次のリリースで提供します。
- `develop` ブランチは開発版であり、サポート・保証の対象外です。

## 脆弱性の報告方法

脆弱性は公開 Issue に書かず、GitHub の Private Vulnerability
Reporting で報告してください（Security タブ → Report a vulnerability）。

報告には、可能な範囲で次の情報を含めてください。

- 再現手順（対象バージョン・環境を含む）
- 影響範囲（何が起きるか、どの条件で起きるか）
- 既知の回避策があればその内容

受領後は数日以内を目安に受領連絡を行い、対応方針（修正リリースの
見通し等）をお知らせします。修正が公開されるまでは、詳細の公開を
控えていただくようお願いします。

## 秘密情報の混入を発見した場合

API キー等の秘密情報がこのリポジトリに混入しているのを見つけた場合も、
公開せず Private Vulnerability Reporting で報告してください。報告や
公開の場に検出値そのものを書かないでください。対応では、値の失効・
ローテーションを最優先します。

## セキュリティ対策の概要

このリポジトリでは、次の対策を組み合わせています。詳細は
[README](README.md) を参照してください。

- 秘密情報スキャン（secretlint）をローカル pre-push と CI 必須チェックの
  二段構えで実行し、スキャナ不在・異常時も止める fail-closed 運用。
  検出値はマスクされ、報告に出しません。
- CodeQL と依存関係レビュー（dependency-review）を PR の必須チェック化。
- E2E（Playwrightスモーク＋axeアクセシビリティ検査、`e2e` ジョブ）を
  PR の必須チェック化し、失敗時はマージを止めます。
- Dependabot による npm・Docker・GitHub Actions の更新確認。
- OSV-Scanner（OSV データベース）と Trivy（開発コンテナーイメージ）に
  よる週次脆弱性スキャン（下記「脆弱性診断の定期確認」）。
- 新規依存は公開後7日ルール（クールダウン）と `ignore-scripts` で
  サプライチェーンリスクを抑えます。
- GitHub Actions はコミット SHA で固定し、トークン権限を最小化。
- 開発コンテナーはワークスペースのみをマウントする least privilege 構成。

依存関係・開発コンテナーのベースイメージ・GitHub Actions の
ピン留めを最新に保ち、README の本番用ヘッダー一覧を本番配信に
適用してください。

## 開発環境の注意

開発サーバーと AI エージェント／IDE 設定は、コード本体と同等の
攻撃面として扱ってください。

- 開発・プレビューサーバーをネットワークに公開しないでください。
  既定はループバック（`127.0.0.1`）限定です。`--host`、
  `host: true`、`0.0.0.0` バインドで公開された開発サーバーは、
  ファイル読み取りやリモートコード実行の攻撃対象になってきました。
  実機確認等で一時的に公開が必要な場合は、信頼できるネットワーク
  内に限定し、作業後は必ず戻してください。
- 外部リポジトリを AI エージェントや IDE で開く前に、
  エージェント／IDE 設定を確認してください。`.claude/`、`.gemini/`、
  `.cursor/`、`.vscode/` 配下のフック・自動実行設定、
  `.github/setup.js` のようなセットアップスクリプト、
  `AGENTS.md` 等の指示ファイルに、外部送信や秘匿を指示する
  不審な内容が含まれている事例（AI エージェント設定汚染）が
  報告されています。身に覚えのない設定ファイルが追加された
  変更は、通常のコード変更と同じ粒度でレビューしてください。
- エージェント／IDE 設定を追加する場合は、フックや自動実行の
  有無を PR で明示してください。
- 不審なエージェント／IDE 設定パス（`.claude/`、`.gemini/`、
  `.cursor/`、`.continue/`、`.codex/`、`.windsurf/`、`CLAUDE.md`、
  `GEMINI.md`、`.cursorrules`、`.mcp.json`、`.aider*`、`.github/`
  配下のローダースクリプト、`.github/muse-instructions.md`、
  `.github/instructions/`、`.github/actions/`、`.vscode/` 配下の
  自動実行設定、`.githooks/`）の存在は、大文字小文字違いも含めて
  `scripts/check-agent-config.mjs` が検知し、CI 必須チェック
  `build`（テスト経由）と `npm run check:agent-config` で
  失敗します。正当な設定を追加する例外手順は、対象ファイルと
  同じ PR で `scripts/agent-config-allowlist.json` に対象パスと
  理由を追加し、PR 概要でフック・自動実行・外部送信の有無を
  明示することです。既存の `.vscode/extensions.json` と
  `.githooks/pre-push` もこの許可リスト例外で通しており、理由の
  ないエントリやワイルドカード等の不正なパスはチェック自体が
  失敗します。許可リストの差分自体がレビュー対象になります。
  また、`AGENTS.md`、`.github/workflows/`、`.devcontainer/` 等の
  正当に存在するファイルの変更は、PR 差分への警告（`::warning`）
  でレビュー確認を促します。警告対象と存在検知対象の同期は
  テストで担保します。

## 脆弱性診断の定期確認

診断は自動で回し、人が確認するのは「失敗に気づいて対応する」部分です。

| 診断 | 頻度 | 対象 | 失敗時の見え方 |
|---|---|---|---|
| Dependabot | 週次（月曜）＋セキュリティ更新は随時 | npm・Docker（開発コンテナー／アプリイメージ）・Docker Compose・GitHub Actions | 更新PR／Securityタブのアラート |
| CI（`npm audit --audit-level=high` 含む） | PR・push・週次（月曜 03:17 UTC） | 依存パッケージ | 必須チェック `build` の失敗 |
| OSV-Scanner（`.github/workflows/security-scan.yml`） | 週次（月曜 03:47 UTC） | `package-lock.json`（OSVデータベース） | ワークフロー失敗＋SecurityタブのSARIFアラート |
| Trivy（同上） | 週次（月曜 03:47 UTC） | 開発コンテナーイメージ（Debianパッケージ含む） | ワークフロー失敗＋SecurityタブのSARIFアラート |
| CodeQL | PR・push・週次 | ソースコード | 必須チェック `analyze` の失敗 |

OSV-Scanner は Dependabot／`npm audit`（GitHub Advisory Database）と
独立した第二の診断源です。Trivy は HIGH／CRITICAL かつ修正版がある
脆弱性で失敗し、修正版がないものは Security タブに表示のみ残ります。

### Trivy ベースライン（既知の赤の件数監視）

開発コンテナーイメージ（`node:26.15.1-bookworm-slim`、digest固定）では、
npm 同梱 `tar` 7.5.22 の HIGH 脆弱性 **22件**（CRITICAL 0件）が既知です。
全件解消には上流が `tar` 8.0.2 以降を同梱する必要があり、現時点では
上流対応待ちです。検知を例外ファイル等で止めて正常に見せる対応はせず、
Security Scan は赤いまま、件数と内容の差分で新規を捉えます。

- ベースライン: HIGH 22件 / CRITICAL 0件（対象は npm 同梱 `tar` 7.5.22）
- 報告・対応の契機: 件数が22件と異なる、新規CVEが現れる、重大度が
  上がる、修正版（`tar` 8.0.2 以降を同梱したイメージ）が公開される
- 再評価: 2027-01-20、または上流修正の公開時のいずれか早い方
- ベースラインと一致する失敗だけでは新規対応を起票しません。未確認
  （スキャン結果を読めない等）は「変化なし」と扱わず、未確認として
  報告します

### 気づく仕組み（通知）

- GitHub の通知設定で、このリポジトリの Actions 失敗と Dependabot
  アラートを購読してください（Watch → Custom → Actions / Security alerts）。
- 週次ワークフロー（CI・Security Scan・CodeQL）の直近実行結果と
  Dependabot アラートの未対応件数を、週1回まとめて確認します。
  異常（失敗・新規アラート）がある場合のみ対応を起票し、正常時は
  報告しません。

### 月次棚卸し

月1回、次を確認します。

- `npm audit`（moderate 以下を含む全件）の結果と、対応しないものの理由
- Dependabot／OSV／Trivy アラートの滞留（未対応のまま残っているもの）
- 固定した GitHub Actions・ベースイメージの更新PRが滞留していないか

対応しない脆弱性は、理由（到達可能性がない等）と再確認時期を記録して
からアラートを閉じます。理由なくアラートを消さないでください。
