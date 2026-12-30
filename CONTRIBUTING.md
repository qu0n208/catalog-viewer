# Contributing

本ドキュメントは、本リポジトリにおける開発の基本方針、ガイドライン
構成、および運用ルールを定義する。人間・AIエージェントの区別なく、
すべての開発者に適用する。

> 基本思想：自動化ファースト（Automate First, Review What Matters）
> 機械で検知できる規約（フォーマット、構文、型不整合、未使用コード等）は
> すべて Linter / Formatter / CI に強制させ、人間および AI の
> レビュー工数は「仕様整合性・設計・境界条件・セキュリティ」の
> 検証に集中させる。

## ドキュメント構成（Single Source of Truth）

重複による陳腐化を防ぐため、役割ごとに正本を1箇所に定めている。

| ファイルパス | 役割・内容 | 主な参照タイミング |
|---|---|---|
| [AGENTS.md](AGENTS.md) | AIエージェント・人間共通の作業指針、ガードレール、完了条件（DoD）、検証コマンド | 作業開始前・実装中 |
| [CONTRIBUTING.md](CONTRIBUTING.md) | 開発の基本思想、ワークフロー、ガイドラインの運用・棚卸しルール（本書） | 初回参画時・運用見直し時 |
| [docs/guidelines/coding-and-lint.md](docs/guidelines/coding-and-lint.md) | ソースコード実装方針、Lint ルール設計・運用の鉄則 | 実装時・環境構築・Lint設定変更時 |
| [docs/guidelines/review-checklist.md](docs/guidelines/review-checklist.md) | ソースコード・テスト・ドキュメントのレビュー観点リスト | PR セルフレビュー・コードレビュー時 |
| [.github/pull_request_template.md](.github/pull_request_template.md) | PR 作成時の記載テンプレート・軽量チェックリスト | PR 作成時 |

## 標準開発・PR ワークフロー

- 文脈確認と計画合意: 既存の仕様・コードを確認する。複数ファイルに
  またがる変更や設計に関わる改修は、実装前に方針と影響範囲を合意する
  （詳細は [AGENTS.md](AGENTS.md)）。
- 最小差分での実装: 1タスク＝1関心事を守り、スコープ外の変更を混ぜない。
- ローカル検証（Definition of Done）: コミット・PR 作成前に、型チェック・
  Lint・関連テスト・ビルド・秘密情報スキャンのすべてをローカルで
  通過させる（コマンドは [AGENTS.md](AGENTS.md) 第0節）。
- PR 作成とセルフレビュー: PRテンプレートに沿って背景・検証結果・
  未検証事項を記載し、レビュー観点リストでセルフレビューする。
- レビューとマージ: CI がすべて通過した PR をレビュー対象とする。
  最終的な品質・セキュリティ責任は承認する人間が負う。

## マイルストーン判定

CIによる自動確認はPRごとに行います。手作業を含む実環境確認は
Issueごとではなく、初期実装、大きな追加実装、リリース前など、
実装のまとまりが閉じるマイルストーンで判定します。

マイルストーンでは、完了、未検証、既知の不具合、後回しを棚卸しし、
未検証事項を次の区分に分けます。

| 区分 | 判定 |
|---|---|
| 致命的 | 通常利用、安全性、リリース経路を阻害する。解消するまで次のまとまりやリリースへ進まない |
| 条件付き | 特定機能を採用する時点で必須。そのマイルストーンまでは後回しできるが、対応済みとは扱わない |
| 後回し可 | 当面の利用と次の実装に影響しない |
| 情報のみ | 制約として把握しておけばよい |

各未検証事項には、影響、確認方法、担当、確認すべきマイルストーン、
未確認のまま止める作業を記録します。判断が必要な項目は、推奨理由と
影響を示して1件ずつ確認します。

通常利用の通し確認と再起動後の永続化確認を成立させてから、
バックアップ復旧、デプロイ、リリースへ進みます。手順書は、文書だけで
開始状態から期待結果まで完了できることを実証して初めて確認完了とし、
実証できない手順は未実証であることと解消条件を明記します。

## ガイドラインを形骸化させないための運用ルール

- ドキュメントは最小限かつ生きた状態に保つ: ルールが増えすぎると
  誰も読まなくなる。Linter や CI で自動強制できるようになった項目は、
  レビュー観点リストから順次削除してスリム化する。
- レビューコメントから仕組みへ還元する: 同じ指摘が2回以上繰り返された
  場合、個人の注意喚起で終わらせず、以下のいずれかに落とし込む。
  - Lint ルールの追加・厳格化
  - 型定義・スキーマ制約の強化
  - [AGENTS.md](AGENTS.md) への禁止事項・手順の追記
- 定期的な棚卸し: マイルストーンや振り返りの時に、開発速度を阻害して
  いる過剰なルールや実態と乖離したチェック項目を見直す。

## Issue運用

改善事項はIssueで管理します。Issueは「何ができたら閉じるか」が言える単位で
起票し、大きな改善は親IssueとサブIssueに分割します。

- 起票はIssueフォーム（バグ報告 / 改善提案 / 作業タスク）を使います
- 脆弱性の報告は公開Issueに書かず、[SECURITY.md](SECURITY.md) の手順を使います
- DependabotアラートはIssue化しません。計画的な作業（メジャーバージョン移行など）
  だけIssueにします
- ラベルは軸ごとに1つだけ付けます
  - 種別: `type: bug` / `type: enhancement` / `type: chore` / `type: docs` /
    `type: security`
  - 優先度: `priority: P0`（即対応）/ `priority: P1`（次にやる）/
    `priority: P2`（いずれ）
  - 状態: `status: needs-triage` / `status: ready` / `status: blocked` /
    `status: needs-decision`
  - 領域: `area: app` / `area: devcontainer` / `area: ci` / `area: deps` /
    `area: docs`
  - 起源: `source: review`（レビュー指摘由来）。将来 `source: report`
    （情報レポート由来）/ `source: daily-review`（日次レビュー由来）等を
    追加する。起源が通常の手動起票の場合は付けなくてよい
- 進捗はGitHub Projectsボードで Backlog → Ready → In progress → In review →
  Done の順に管理します
- マイルストーンは日付ではなくリリース単位（例: `v1.0`）で切ります
- 週1回のトリアージで新規Issueに種別・優先度・状態を付け、やる・保留・
  見送るを決めます

## ブランチ運用

```
main ← develop ← feature/xxx
```

- `main`: リリース可能な状態を保つ本番ブランチ。直接コミット・直接プッシュは禁止
- `develop`: 開発の統合ブランチ。`feature/xxx` からのPRで取り込む。直接プッシュは禁止
- `feature/xxx`: 個別の実装用ブランチ。`develop` から切り、完了したら `develop` へPRを出す
  - Issueに対応する場合は `feature/<Issue番号>-<内容>` とします
    （例: `feature/3-issue-management`）
  - Issueがない場合は `xxx` に実装内容が分かる短い名前を使います
    （例: `feature/login-form`）
  - 修正系は `fix/xxx`、依存関係更新は Dependabot が自動で作成する
- `develop` から `main` への反映は、リリース時に `develop` → `main` のPRで行う
- 緊急修正（hotfix）は `main` から `fix/xxx` を切り、`main` と `develop` の両方へ反映する

`main` と `develop` はブランチ保護（ルールセット）で、PR必須・CI/CodeQLの
ステータスチェック必須・force push禁止・削除禁止に設定します。

## 開発の流れ

1. Issueを確認し、`develop` から `feature/<Issue番号>-<内容>` を切る
2. 実装し、ローカルで `npm test`、`npm run lint`、`npm run build`、
   `npm run secretlint` を通す（DoDの詳細は [AGENTS.md](AGENTS.md)）
3. `develop` 向けにPRを出す（PRテンプレートの項目を埋め、本文に
   `Closes #<Issue番号>` と書いてIssueと連携する）
4. CI（audit / Lint / ビルド / 依存関係レビュー）と CodeQL が通ったらマージする
5. マージ後は `feature/xxx` ブランチを削除する

## リリース手順

バージョニングは SemVer（`vX.Y.Z`）を使います。`v1.0.0` 未満では、
機能追加・破壊的変更でマイナー（Y）、修正・保守でパッチ（Z）を上げます。

初回リリースは仮リリースとして `v0.1.0` とします。`main` への反映は
仮リリースの時点で行い、それまでは実装を `develop` に積みます。
仮リリースでは、リリース範囲として定めたIssueの完了、必須チェックの
成功、マイルストーン判定で致命的な未検証事項が残っていないことを
確認してから次へ進みます。範囲内のIssueが
起票のみで残っている状態では、バージョン更新やリリースの承認を
求めません。

1. リリースするバージョンを決め、対応するマイルストーンのIssueが
   すべて完了していることと、マイルストーン判定で致命的な未検証事項が
   残っていないことを確認する。`develop` が `main` の祖先であることと、
   両ブランチのツリー差分がリリース内容として意図どおりであることも
   確認する
2. `develop` から `feature/release-vX.Y.Z` を切り、`package.json` と
   `package-lock.json` の `version` を `X.Y.Z` に更新して `develop` へPRを出す
   （既にそのバージョンの場合は、両ファイルが一致していることを確認する）
3. `develop` → `main` のリリースPRを出す（タイトル例: `release: vX.Y.Z`）。
   本文には含まれる主な変更と、対応するマイルストーンへのリンクを書く。
   リリースPRは内容を提示して止め、メンテナーが内容を確認して
   明示的に指示した後にだけマージする。承認プロンプトを先行して出さない
4. 必須チェック（`build` / `analyze` / `dependency-review` / `e2e`）が通ったら、
   マージコミットでマージする（squashしない。`develop` との履歴を保つため）
5. `main` のマージコミットがタグ対象であることを確認し、タグ `vX.Y.Z` を付け、GitHub Releaseを作成する。
   タグとGitHub Releaseの作成は自動連携では行えないため、
   メンテナーが手動で行う
   - Release notesは自動生成を使い、カテゴリ分けは `.github/release.yml` の
     ラベル設定に従う。冒頭にハイライトを手書きで追記する
   - `CHANGELOG.md` は置かない（GitHub Releaseを正とする）
6. `main` へのpushでCIとCodeQLが成功していることを確認し、
   マイルストーンを閉じる

緊急修正（hotfix）はパッチバージョンを上げ、`main` から切った `fix/xxx` を
`main` へPRし、同じ変更を `develop` へも反映してからタグを付けます。

## コミットメッセージ

Conventional Commits 形式を使います。

```
<type>(<scope>): <summary>
```

- type: `feat` / `fix` / `docs` / `refactor` / `test` / `chore` / `security` / `deps`
- 例: `feat(auth): add login form`, `fix(app): remove missing asset reference`

## セキュリティ

- 秘密情報（トークン、鍵、`.env`）をコミットしないでください。`.gitignore` で除外済みですが、追加前に確認してください
- 脆弱性の報告は [SECURITY.md](SECURITY.md) の手順に従ってください（公開Issueに書かないでください）
- 依存関係の追加・更新はロックファイル（`package-lock.json`）も一緒にコミットしてください
