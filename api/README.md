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

## コマンド

```bash
npm run build:api        # api/ を dist-api/ へコンパイル
npm run generate:openapi # docs/api/openapi.json を再生成
npm run start:api        # コンパイル済み API を起動
```

ルートやスキーマを変更したら `npm run generate:openapi` で正本を
再生成してください。生成物とスキーマの一致はテストで検証します。

## ローカル参照構成

リポジトリルートで `.env.example` を `.env` にコピーして値を設定し、
次を実行します。

```bash
docker compose up --build
curl http://127.0.0.1:3000/health
```

フロントは `http://127.0.0.1:5173`、S3 互換ストレージは
`http://127.0.0.1:8333` で待ち受けます。公開ポートはいずれも
ループバックのみです。
