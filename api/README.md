# API

TypeScript + Hono による API です。API契約の正本は
`docs/api/openapi.json` で、Hono + Zod スキーマから生成します。

## 層規約

| 層 | 置き場所 | 責務 |
|---|---|---|
| routes | `api/src/routes/` | 入出力と検証。Zod スキーマで OpenAPI へ登録し、services を呼ぶ。DB へ直接触れない |
| services | `api/src/services/` | 業務ロジックと認可判定。routes から呼ばれ、DB アクセス層を使う |
| DBアクセス | `api/src/db/` | 永続化。SQL と接続管理をここに閉じ込める |

- 認可はサーバー側で強制し、判定は操作ごとに行います。
- 設定は環境変数のみで渡します。必須項目が欠けている、または
  形式が不正な場合は、項目名を示して起動に失敗します。
  秘密情報はリポジトリ・メタデータに入れません。

## 環境変数

| 名前 | 必須 | 用途 |
|---|---|---|
| `API_HOST` | 任意（既定 `0.0.0.0`） | 待ち受けアドレス |
| `API_PORT` | 任意（既定 `3000`） | 待ち受けポート |
| `DATABASE_URL` | 必須 | PostgreSQL 互換 DB への接続文字列 |
| `S3_ENDPOINT` | 必須 | S3 互換ストレージのエンドポイント |
| `S3_REGION` | 必須 | S3 リージョン |
| `S3_BUCKET` | 必須 | 画像用バケット |
| `S3_ACCESS_KEY_ID` | 必須 | S3 アクセスキー |
| `S3_SECRET_ACCESS_KEY` | 必須 | S3 シークレットキー |
| `NODE_ENV` | 任意（既定 `development`） | 実行環境。公開デプロイでは `production` |
| `DEV_ADMIN_ENABLED` | 任意（既定 `false`） | 開発用管理者の有効化。`production` では有効化すると起動に失敗する |
| `OIDC_ISSUER_URL` | OIDC使用時必須 | 汎用OIDC IdPのissuer URL |
| `OIDC_CLIENT_ID` | OIDC使用時必須 | OIDCクライアントID |
| `OIDC_CLIENT_SECRET` | 任意 | confidential clientの場合のシークレット（PKCE併用） |
| `OIDC_REDIRECT_URI` | OIDC使用時必須 | ブラウザから到達する `/api/auth/callback` のURL |
| `INITIAL_ADMIN_EMAIL` | 任意 | 初回ログインで管理者になるアドレス |

## コマンド

```bash
npm run build:api        # api/ を dist-api/ へコンパイル
npm run generate:openapi # docs/api/openapi.json を再生成
npm run start:api        # コンパイル済み API を起動
```

ルートやスキーマを変更したら `npm run generate:openapi` で正本を
再生成してください。生成物とスキーマの一致はテストで検証します。

## ローカル参照構成

PostgreSQL（db）とS3互換ストレージ（storage）は `compose.yaml` が
コンテナーとして起動するため、ローカルへ別途インストールする必要は
ありません。実行場所は開発コンテナーの中ではなく、ホスト／WSL側の
ターミナルです（コンテナー内には `docker` も `curl` もありません）。

リポジトリルートで `.env.example` を `.env` にコピーし、
`POSTGRES_PASSWORD`・`S3_ACCESS_KEY_ID`・`S3_SECRET_ACCESS_KEY`
（ローカル確認用に任意の文字列でよい）を設定してから次を実行します。
未設定のままでは、必須変数のエラーで起動前に止まります。
管理画面を試す場合は `DEV_ADMIN_ENABLED=true` も設定してください。

```bash
docker compose up --build
# 別ターミナル（ホスト／WSL側）で
curl http://127.0.0.1:3000/health
# {"status":"ok","checks":{"database":"ok","storage":"ok"}}
```

フロントは `http://127.0.0.1:4173`、S3 互換ストレージは
`http://127.0.0.1:8333` で待ち受けます。公開ポートはいずれも
ループバックのみです。定義保存から閲覧までの確認手順は
[参照構成スモーク確認手順](../docs/reference-smoke.md) を参照してください。

なお、パスワードを含む接続文字列（`DATABASE_URL` の実値）を
ファイルに直書きすると、ダミーでもsecretlintが検知してpushを止めます。
接続文字列は環境変数で渡し、必要な場合はユーザー・パスワード・DB名を
個別の環境変数に分けて実行時に組み立ててください。

## メタデータ定義

- `GET /definition` は認証済みには最新版全体を、未認証には閲覧可項目のみ・権限設定なしの公開版を返します。未保存の間は版0の初期テンプレートが元になります。
- `PUT /definition` は管理者のみが保存でき、`expectedVersion` が現在の版と
  一致する場合に新しい版として保存します。不一致は競合（409）として拒否し、
  自動マージはしません。再読み込みしてから編集し直してください。
- 定義は版ごとにDBへ保持し、保存者と保存時刻を記録します。
- スキーマ変更はマイグレーションとしてAPI起動時に適用します。適用済みの
  マイグレーションは書き換えず、新しいものを追加してください。
- マイグレーションは単一コネクションで実行し、複数インスタンスの同時起動は
  アドバイザリロックで直列化します。ロック待ちが上限を超えた場合と
  マイグレーションが失敗した場合は、そのAPIインスタンスだけが終了コード1で
  終了します。失敗したマイグレーションはロールバックされ、適用済みの
  マイグレーションと既存データは変わりません。

## 認証・認可

- ログインは汎用OIDC（認可コード＋PKCE、IDトークンはissuerのJWKSで
  RS256検証）です。IdPは本人確認のみを担い、招待・ロール
  （管理者／編集者）・無効化はアプリ側で管理します。招待は
  メールアドレス宛てで7日間有効、招待されたアドレスで初回ログイン
  した時点で結び付きます。未招待アカウントは管理機能を使えません。
- セッションは不透明トークンのHttpOnly Cookie（7日）で、トークンの
  ハッシュのみDBに保持します。無効化すると既存セッションは即時失効
  します。最後の管理者は無効化・降格できません。
- 編集範囲はメタデータ定義の1設定（既定は全レコード）で、認可判定は
  操作ごとに行います（削除範囲の将来分離に備え `deleteScope` 未設定時は
  編集範囲に従います）。履歴復旧と定義保存・ユーザー管理は管理者のみです。
- 開発用管理者は `DEV_ADMIN_ENABLED=true` を本番以外で設定し、Composeでは画面側も `.env` の `DEV_ADMIN_ENABLED` から決まります（変更後は再ビルドが必要です）。Compose以外で画面をビルドする場合は `VITE_DEV_ADMIN_ENABLED=true` が必要です。
  公開デプロイではどちらも有効化しないでください。

画像は `POST /images`（要認証、JPEG/PNG/WebP、各7MBまで、EXIF等のメタデータ除去後にS3互換ストレージへ保管、バケットは初回に作成）で受け付け、返るキーをレコードの画像項目値（キー＋代替テキストの配列）に入れます。配信は `GET /images/{key}` です。
